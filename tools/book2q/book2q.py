#!/usr/bin/env python3
"""book2q — توليد أسئلة مسابقات من الكتب باستخدام Gemini CLI، ثم فحصها قبل المراجعة البشرية.

الخطوات:
  1) split     : تقطيع الكتاب (PDF أو TXT) إلى أجزاء        → data/books/<الاسم>/chunks.jsonl
  2) generate  : إرسال كل جزء إلى Gemini CLI                 → data/books/<الاسم>/raw.jsonl
  3) check     : فحص تلقائي (الاقتباس موجود في النص؟ الإجابة في الاقتباس؟ مكرر؟)
                 → data/review/<الاسم>.json (بانتظار المراجعة) و <الاسم>.rejected.json
  4) راجِع الأسئلة في tools/review.html واحفظ الملف المعتمد في data/extra/
  5) python3 tools/build_qbank.py … data/extra  لإدخالها في بنك الأسئلة

أمثلة:
  python3 tools/book2q/book2q.py split  كتاب.pdf --name sira --pages 4
  python3 tools/book2q/book2q.py generate sira --count 8 --types open,tf,guess --difficulty m --category "سيرة وصحابة"
  python3 tools/book2q/book2q.py check sira

يعمل بمكتبة بايثون القياسية فقط. للـ PDF يستعمل pdftotext (poppler) إن وُجد، وإلا pypdf.
"""
import argparse, json, os, re, shutil, subprocess, sys, time

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
BOOKS = os.path.join(ROOT, 'data', 'books')
REVIEW = os.path.join(ROOT, 'data', 'review')
PROMPT = os.path.join(os.path.dirname(__file__), 'prompt.md')
CATS = ['ديني', 'قرآن', 'سيرة وصحابة', 'تاريخ', 'جغرافيا', 'مدن وعواصم', 'ثقافي', 'علوم', 'طب وصحة', 'حيوان ونبات',
        'لغة وأدب', 'شخصيات', 'كورة', 'رياضة', 'أفلام ومسلسلات', 'فن وترفيه']
TYPES = ['open', 'tf', 'guess', 'riddle', 'fill']


def jl_read(p):
    if not os.path.exists(p): return []
    with open(p, encoding='utf-8') as f: return [json.loads(l) for l in f if l.strip()]


def jl_append(p, row):
    with open(p, 'a', encoding='utf-8') as f: f.write(json.dumps(row, ensure_ascii=False) + '\n')


def norm(s):
    """توحيد النص للمقارنة: حذف التشكيل والتطويل وعلامات الترقيم، وتوحيد الألف والتاء المربوطة والياء."""
    s = re.sub(r'[\u064B-\u0652\u0670\u0640]', '', str(s))
    for a, b in (('أ', 'ا'), ('إ', 'ا'), ('آ', 'ا'), ('ٱ', 'ا'), ('ة', 'ه'), ('ى', 'ي'), ('ؤ', 'و'), ('ئ', 'ي')): s = s.replace(a, b)
    s = s.translate(str.maketrans('٠١٢٣٤٥٦٧٨٩', '0123456789'))
    s = re.sub(r'[^\w\s]', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


def skeleton(s):
    """هيكل الكلمات بلا ألف ولا لام: يتجاوز قلب «لا/لأ» الذي تُحدثه أدوات استخراج PDF العربية."""
    return re.sub(r'[\sال]', '', norm(s))


def clean_pdf_text(t):
    """تنظيف نص PDF عربي: حذف علامات الاتجاه المخفية، فك أشكال العرض، وإصلاح «األول» ← «الأول»."""
    import unicodedata
    t = re.sub(r'[\u200e\u200f\u202a-\u202e\u2066-\u2069]', '', unicodedata.normalize('NFKC', t))
    # أدوات PDF تقلب ربطة «لأ/لإ/لآ/لا» بعد «ال» التعريف: ا + أ + ل ← ال + أ
    t = re.sub(r'(?<![\u0621-\u064A])([وفبك]?)ا([اأإآ])ل', r'\1ال\2', t)
    return t


# ---------------- 1) التقطيع ----------------
def read_pages(path):
    if path.lower().endswith('.pdf'):
        if shutil.which('pdftotext'):
            txt = subprocess.run(['pdftotext', '-enc', 'UTF-8', path, '-'], capture_output=True, check=True).stdout.decode('utf-8', 'replace')
            return [clean_pdf_text(p) for p in txt.split('\f')]
        try:
            from pypdf import PdfReader
        except ImportError:
            sys.exit('لقراءة PDF ثبّت poppler (pdftotext) أو: pip install pypdf')
        return [clean_pdf_text(p.extract_text() or '') for p in PdfReader(path).pages]
    with open(path, encoding='utf-8') as f: txt = f.read()
    if '\f' in txt: return txt.split('\f')
    # ملف نصي بلا صفحات: «صفحة» افتراضية كل ~2500 حرف عند حدود الفقرات
    pages, cur = [], ''
    for para in re.split(r'\n\s*\n', txt):
        if len(cur) + len(para) > 2500 and cur: pages.append(cur); cur = ''
        cur += para + '\n\n'
    if cur.strip(): pages.append(cur)
    return pages


def cmd_split(a):
    pages = read_pages(a.file)
    name = a.name or re.sub(r'\W+', '_', os.path.splitext(os.path.basename(a.file))[0]).strip('_')
    d = os.path.join(BOOKS, name); os.makedirs(d, exist_ok=True)
    out = os.path.join(d, 'chunks.jsonl')
    if os.path.exists(out): os.remove(out)
    n = 0
    for i in range(0, len(pages), a.pages):
        text = '\n'.join(pages[i:i + a.pages]).strip()
        if len(norm(text)) < 200: continue  # صفحات فارغة أو فهارس قصيرة
        jl_append(out, {'id': f'{name}-{i + 1:04d}', 'book': a.title or name, 'pages': f'{i + 1}-{min(i + a.pages, len(pages))}', 'text': text}); n += 1
    arabic = sum(len(re.findall(r'[\u0600-\u06FF]', p)) for p in pages)
    print(f'✓ {len(pages)} صفحة → {n} جزءاً في {os.path.relpath(out, ROOT)}')
    if arabic < 100: print('⚠️ النص المستخرج يكاد يخلو من العربية: قد يكون الكتاب صوراً ممسوحة ضوئياً (يحتاج OCR).')
    meta = {'name': name, 'title': a.title or name, 'source': os.path.basename(a.file), 'pages': len(pages)}
    json.dump(meta, open(os.path.join(d, 'meta.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


# ---------------- 2) التوليد ----------------
def extract_json(text):
    text = re.sub(r'^```(?:json)?\s*|\s*```$', '', text.strip(), flags=re.M)
    m = re.search(r'\[.*\]', text, re.S)
    if not m: raise ValueError('لا يوجد JSON في الرد')
    data = json.loads(m.group(0))
    if not isinstance(data, list): raise ValueError('الرد ليس قائمة')
    return data


def call_gemini(cmd, prompt, text, timeout):
    """يشغّل Gemini CLI بلا واجهة: الأمر في -p ونص الجزء عبر stdin، والمخرج JSON فيه الحقل response."""
    args = cmd.split() + ['-p', prompt, '--output-format', 'json']
    r = subprocess.run(args, input=text.encode('utf-8'), capture_output=True, timeout=timeout)
    out = r.stdout.decode('utf-8', 'replace')
    if r.returncode != 0: raise RuntimeError((r.stderr.decode('utf-8', 'replace') or out)[-400:])
    try:
        wrapper = json.loads(out)
        out = wrapper.get('response', out) if isinstance(wrapper, dict) else out
    except json.JSONDecodeError:
        pass  # بعض الإصدارات تطبع النص مباشرة
    return extract_json(out)


def cmd_generate(a):
    d = os.path.join(BOOKS, a.name)
    chunks = jl_read(os.path.join(d, 'chunks.jsonl'))
    if not chunks: sys.exit(f'لا توجد أجزاء: شغّل split أولاً ({d})')
    raw_p = os.path.join(d, 'raw.jsonl')
    done = {r['chunk'] for r in jl_read(raw_p)}
    tpl = open(PROMPT, encoding='utf-8').read()
    todo = [c for c in chunks if c['id'] not in done][:a.limit or None]
    print(f'{len(done)} جزءاً منجزاً سابقاً، {len(todo)} للتوليد الآن (الأمر: {a.gemini})')
    for k, c in enumerate(todo, 1):
        prompt = (tpl.replace('{book}', c['book']).replace('{pages}', c['pages']).replace('{count}', str(a.count))
                  .replace('{types}', a.types).replace('{difficulty}', a.difficulty).replace('{category}', a.category or 'اختر الأنسب')
                  .replace('{extra}', ('6. ' + a.extra) if a.extra else ''))
        for attempt in range(1, a.retries + 1):
            try:
                qs = call_gemini(a.gemini, prompt, c['text'], a.timeout)
                jl_append(raw_p, {'chunk': c['id'], 'book': c['book'], 'pages': c['pages'], 'questions': qs, 'at': time.strftime('%Y-%m-%d %H:%M')})
                print(f'  [{k}/{len(todo)}] {c["id"]} ص{c["pages"]}: {len(qs)} سؤالاً')
                break
            except Exception as e:  # noqa: BLE001 — نعيد المحاولة على أي خطأ من الأداة
                print(f'  [{k}/{len(todo)}] {c["id"]} محاولة {attempt} فشلت: {str(e)[:160]}')
                time.sleep(a.delay * attempt * 2)
        time.sleep(a.delay)
    print('✓ انتهى. التالي: check')


# ---------------- 3) الفحص ----------------
def existing_questions():
    p = os.path.join(ROOT, 'js', 'qbank.js')
    if not os.path.exists(p): return set()
    txt = open(p, encoding='utf-8').read()
    rows = json.loads(re.search(r'=\s*(\[.*\])\s*;?\s*$', txt, re.S).group(1))
    return {norm(r[1]).replace(' ', '') for r in rows}


def problems(q, chunk_text):
    """أسباب رفض السؤال (قائمة فارغة = سليم)."""
    out = []
    Q, A, T = str(q.get('q', '')).strip(), str(q.get('a', '')).strip(), q.get('t')
    quote = str(q.get('quote', '')).strip()
    if not Q or not A: return ['سؤال أو إجابة فارغة']
    if T not in TYPES: out.append(f'نوع غير معروف: {T}')
    if q.get('d') not in ('e', 'm', 'h', 'x'): out.append('صعوبة غير معروفة')
    if T == 'tf' and A not in ('نعم', 'لا'): out.append('إجابة صح/خطأ ليست نعم/لا')
    if T == 'guess' and not re.match(r'^[\d٠-٩]', A): out.append('إجابة خمّن ليست رقماً')
    if T in ('open', 'riddle', 'fill') and len(A) > 30: out.append('إجابة أطول من 30 حرفاً')
    if len(Q) > 220: out.append('سؤال طويل')
    if re.search(r'(حسب|وفق|في) (النص|الفصل|الكتاب|هذا الجزء)|المذكور (أعلاه|في النص)', Q): out.append('السؤال يعتمد على النص')
    nt, nq_ = norm(chunk_text), norm(quote)
    if len(nq_) < 12: out.append('لا يوجد اقتباس')
    elif nq_ not in nt and skeleton(quote) not in skeleton(chunk_text):
        # نسمح باختلاف بسيط: 80% من هياكل كلمات الاقتباس موجودة في النص
        tw = {skeleton(w) for w in nt.split()}; words = [skeleton(w) for w in nq_.split()]
        hit = sum(1 for w in words if w in tw)
        if hit / max(1, len(words)) < .8: out.append('الاقتباس غير موجود في النص (احتمال اختلاق)')
    if T != 'tf':
        na = norm(A).replace('ال', '', 1) if norm(A).startswith('ال') else norm(A)
        key = re.sub(r'\D', '', na) if T == 'guess' else na
        if key and key not in norm(quote).replace(' ', '') and (T == 'guess' or skeleton(key) not in skeleton(quote)): out.append('الإجابة غير موجودة في الاقتباس')
    return out


def cmd_check(a):
    d = os.path.join(BOOKS, a.name)
    chunks = {c['id']: c for c in jl_read(os.path.join(d, 'chunks.jsonl'))}
    raw = jl_read(os.path.join(d, 'raw.jsonl'))
    if not raw: sys.exit('لا توجد نتائج: شغّل generate أولاً')
    seen = existing_questions()
    ok, bad = [], []
    for r in raw:
        text = chunks.get(r['chunk'], {}).get('text', '')
        for q in r['questions']:
            if not isinstance(q, dict): continue
            why = problems(q, text)
            k = norm(q.get('q', '')).replace(' ', '')
            if not why and k in seen: why = ['مكرر مع البنك أو مع سؤال سابق']
            seen.add(k)
            c = q.get('c') if q.get('c') in CATS else 'ثقافي'
            row = {'q': str(q.get('q', '')).strip(), 'a': str(q.get('a', '')).strip(), 'c': c, 'd': q.get('d', 'm'), 't': q.get('t', 'open'),
                   'quote': q.get('quote', ''), 'src': f"{r['book']} — ص{q.get('page') or r['pages']}", 'by': 'gemini', 'chunk': r['chunk']}
            if why: row['why'] = why; bad.append(row)
            else: row['status'] = 'pending'; ok.append(row)
    os.makedirs(REVIEW, exist_ok=True)
    p_ok, p_bad = os.path.join(REVIEW, a.name + '.json'), os.path.join(REVIEW, a.name + '.rejected.json')
    json.dump(ok, open(p_ok, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    json.dump(bad, open(p_bad, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    from collections import Counter
    print(f'✓ {len(ok)} سؤالاً بانتظار المراجعة → {os.path.relpath(p_ok, ROOT)}')
    print(f'✗ {len(bad)} مرفوضاً تلقائياً → {os.path.relpath(p_bad, ROOT)}')
    for w, n in Counter(w for b in bad for w in b['why']).most_common(): print(f'    {n:4d}  {w}')
    print('التالي: افتح tools/review.html واختر الملف، ثم احفظ المعتمد في data/extra/')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest='cmd', required=True)
    s = sp.add_parser('split', help='تقطيع كتاب إلى أجزاء')
    s.add_argument('file'); s.add_argument('--name'); s.add_argument('--title', help='اسم الكتاب كما يظهر في المصدر')
    s.add_argument('--pages', type=int, default=4, help='عدد الصفحات في كل جزء (افتراضي 4)')
    g = sp.add_parser('generate', help='توليد الأسئلة عبر Gemini CLI')
    g.add_argument('name'); g.add_argument('--count', type=int, default=8)
    g.add_argument('--types', default='open,tf,guess'); g.add_argument('--difficulty', default='منوّعة بين e و m و h')
    g.add_argument('--category'); g.add_argument('--extra', help='تعليمات إضافية للصياغة')
    g.add_argument('--gemini', default='gemini', help='أمر Gemini CLI، مثل: "gemini -m gemini-2.5-flash"')
    g.add_argument('--limit', type=int, default=0, help='عدد الأجزاء في هذا التشغيل (0 = الكل)')
    g.add_argument('--delay', type=float, default=2, help='ثوانٍ بين الطلبات')
    g.add_argument('--retries', type=int, default=3); g.add_argument('--timeout', type=int, default=180)
    c = sp.add_parser('check', help='الفحص التلقائي وإعداد ملف المراجعة'); c.add_argument('name')
    a = ap.parse_args()
    {'split': cmd_split, 'generate': cmd_generate, 'check': cmd_check}[a.cmd](a)


if __name__ == '__main__':
    main()
