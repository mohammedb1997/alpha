"""بناء بنك أسئلة ألفا جيمنج من قاعدة PocketBase + البنك القديم.
الاستخدام: python3 build_qbank.py data.db data/qbank-base-819.js js/qbank.js [data/extra]
مجلد extra (اختياري): ملفات JSON فيها أسئلة إضافية {q,a,c,d,t,src,status} — يدخل منها ما حالته approved فقط
(من Claude أو من أداة Gemini بعد المراجعة في tools/review.html). المصدر يُحفظ حقلاً سابعاً.
كل سؤال: [الحرف، السؤال، الإجابة، التصنيف، الصعوبة e/m/h/x، النوع]
النوع: open (سؤال وجواب) | tf (صح/خطأ) | guess (خمّن الرقم) | riddle (لغز) | fill (أكمل)
الحرف فارغ إذا كانت الإجابة لا تبدأ بحرف السؤال (لا يدخل لعبة الحروف)."""
import sqlite3, re, json, collections, sys
DB, OLD, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
EXTRA = sys.argv[4] if len(sys.argv) > 4 else None
import glob, os
LET = set('أبتثجحخدذرزسشصضطظعغفقكلمنهوي')
def nl(ch): return {'ا': 'أ', 'إ': 'أ', 'آ': 'أ', 'ء': 'أ', 'ة': 'ه', 'ى': 'ي'}.get(ch, ch)
def lead(a): return re.sub(r'^[\s"«»\'(\[“”]+', '', a)
def letter_ok(a, l):
    a = lead(a); c = [a] + ([a[2:]] if a.startswith('ال') and len(a) > 3 else [])
    return any(x and nl(x[0]) == l for x in c)
def nq(s):
    s = re.sub(r'[\u064B-\u0652\u0640]', '', s); s = re.sub(r'[^\w]', '', s)
    for a, b in (('أ', 'ا'), ('إ', 'ا'), ('آ', 'ا'), ('ة', 'ه'), ('ى', 'ي')): s = s.replace(a, b)
    return s
def has(p, s): return re.search(p, s) is not None

# ---------- التصنيفات ----------
BASE = {
 'ديني': 'ديني', 'فقه وأحكام': 'ديني', 'قرآني وعلوم القرآن': 'قرآن', 'الصحابة والتابعين': 'سيرة وصحابة', 'نبوي وسيرة': 'سيرة وصحابة',
 'تاريخي': 'تاريخ', 'جغرافي': 'جغرافيا', 'علمي وتكنولوجي': 'علوم', 'طبي وصحي': 'طب وصحة', 'لغوي ومعاجم': 'لغة وأدب', 'أدبي وروائي': 'لغة وأدب',
 'شخصيات وسير': 'شخصيات', 'رياضي': 'رياضة', 'ثقافي وعام': 'ثقافي', 'قصص وأساطير': 'ثقافي', 'سياسة واقتصاد': 'ثقافي', 'فلسفة وفكر': 'ثقافي',
 'وثائقي ومعرفي': 'ثقافي', 'فني وموسيقي': 'فن وترفيه', 'سينما وأفلام': 'أفلام ومسلسلات', 'مسلسلات وتلفزيون': 'أفلام ومسلسلات',
 'ألعاب وإلكترونيات': 'فن وترفيه', 'أطفال وكرتون': 'فن وترفيه',
 # البنك القديم
 'حيوان': 'حيوان ونبات', 'نبات': 'حيوان ونبات', 'بلاد': 'جغرافيا', 'طب': 'طب وصحة', 'إنسان': 'طب وصحة', 'تاريخ': 'تاريخ',
 'ثقافي': 'ثقافي', 'جماد': 'ثقافي', 'اجتماعي': 'ثقافي', 'علاقات': 'ثقافي'}
KORA = r'كرة القدم|كأس العالم|مونديال|الفيفا|فيفا|منتخب|هداف|دوري أبطال|الدوري (الإنجليزي|الإسباني|الإيطالي|السعودي)|ريال مدريد|برشلونة|ميسي|رونالدو|مارادونا|بيليه|حارس المرمى|ركلة'
FILM = r'فيلم|أفلام|ممثل(ة)? (سينمائي|مسرحي|كوميدي|أمريكي|مصري|هندي|بريطاني)|نجم (الكوميديا|السينما)|مسلسل|هوليوود|أوسكار|سينما|بوليوود|المخرج السينمائي|تلفزيوني'
CITY = r'مدينة|المدينة التي|عاصمة|العاصمة'
ANIM = r'حيوان|طائر|الطيور|سمك|الأسماك|حشر|زواحف|الثدييات|نبات|شجر|الأزهار|زهرة'
def category(cat, q, a):
    g = BASE.get(cat, 'ثقافي')
    if g in ('ديني', 'قرآن', 'سيرة وصحابة'): return g
    if has(KORA, q): return 'كورة'
    if has(FILM, q) and g not in ('تاريخ',): return 'أفلام ومسلسلات'
    if g in ('جغرافيا', 'تاريخ', 'ثقافي') and has(CITY, q) and not has(r'المدينة المنورة', q): return 'مدن وعواصم'
    if g in ('علوم', 'ثقافي', 'طب وصحة') and has(ANIM, q): return 'حيوان ونبات'
    return g

# ---------- النوع ----------
TF_A = r'^(نعم|لا|كلا|صح|صحيح|خطأ|خاطئ|خاطئة|صحيحة)(?=$|[\s،,.:؛!-])'
def tf_value(a):
    m = re.match(TF_A, a)
    if not m: return None
    w = m.group(1)
    return {'نعم': 'نعم', 'لا': 'لا', 'كلا': 'لا', 'صح': 'صح', 'صحيح': 'صح', 'صحيحة': 'صح', 'خطأ': 'خطأ', 'خاطئ': 'خطأ', 'خاطئة': 'خطأ'}[w]
def qtype(typ, q, a):
    if typ == 'true_false' or has(r'^(هل|أهل)\s|صح(يح)? أم خط', q):
        v = tf_value(a)
        return ('tf', v) if v else (None, a)
    if tf_value(a) and has(r'صح(يح)? أم خط', q): return 'tf', tf_value(a)
    if typ == 'riddle' or has(r'ما (هو |هي )?الشيء الذي|^لغز|ما الذي .* ولا ', q): return 'riddle', a
    if typ == 'fill_in_the_blank' or has(r'^أكمل|أكمل (المثل|البيت|الآية|الحديث|العبارة)|\.{4,}|…', q): return 'fill', a
    if has(r'^[\d٠-٩][\d٠-٩,.\s]*($|[^\d])', a) and has(r'^(كم|متى|في أي عام|في أي سنة|في عام|عام)|كم (عدد|يبلغ|سنة|مرة)', q) and len(a) <= 25: return 'guess', a
    return 'open', a
DIFF = {'سهل': 'e', 'متوسط': 'm', 'صعب': 'h', 'عباقرة': 'x'}

old = json.loads(re.search(r'=\s*(\[.*\])\s*;?\s*$', open(OLD, encoding='utf-8').read(), re.S).group(1))
out, seen, why = [], set(), collections.Counter()
for row in old:
    l, q, a, c, d = row[:5]
    seen.add(nq(q)); out.append([l, q, a, category(c, q, a), d, 'open'])
n_old = len(out)
for fl, cat, diff, typ, q, a in sqlite3.connect(DB).execute(
        "select first_letter,category,difficulty,question_type,question,answer_summary from question_bank"):
    q = re.sub(r'\s+', ' ', q or '').strip(); a = re.sub(r'\s+', ' ', a or '').strip().rstrip('.،,؛ ').strip('"«»“”')
    if not q or not a: why['فارغ'] += 1; continue
    if len(q) > 220 or len(q) < 8: why['طول السؤال'] += 1; continue
    if has(r'(هذا|هذه|ذلك|تلك|بهذا|بهذه|لهذا|لهذه) ?(ال)?(جانب|حالة|حكم|أمر|مسألة|صورة|نوع|شخص|رجل|مريض|فعل|عمل|باب)', q): why['سؤال مقتطع من سياق'] += 1; continue
    t, a2 = qtype(typ, q, a)
    if t is None: why['سؤال «هل» بإجابة غير واضحة'] += 1; continue
    lim = {'tf': 99, 'guess': 25, 'open': 30, 'riddle': 30, 'fill': 30}[t]
    if len(a2) > lim: why['إجابة طويلة'] += 1; continue
    if not q.endswith(('؟', '?')): q = q.rstrip('.: ') + '؟'
    k = nq(q)
    if k in seen: why['مكرر'] += 1; continue
    seen.add(k)
    l = nl(fl.strip()[:1]) if fl and fl.strip() else nl(lead(a2)[:1])
    if t == 'tf' or l not in LET or not letter_ok(a2, l): l = ''
    out.append([l, q, a2, category(cat, q, a2), DIFF.get(diff, 'm'), t])
n_db = len(out)
if EXTRA:
    ex = collections.Counter()
    for fn in sorted(glob.glob(os.path.join(EXTRA, '*.json'))):
        for r in json.load(open(fn, encoding='utf-8')):
            if r.get('status') != 'approved': ex['غير معتمد'] += 1; continue
            q = re.sub(r'\s+', ' ', r['q']).strip(); a = re.sub(r'\s+', ' ', r['a']).strip()
            t = r.get('t', 'open'); c = r.get('c') if r.get('c') in set(BASE.values()) | {'مدن وعواصم', 'كورة', 'حيوان ونبات'} else 'ثقافي'
            if t not in ('open', 'tf', 'guess', 'riddle', 'fill') or not q or not a: ex['غير صالح'] += 1; continue
            if not q.endswith(('؟', '?')): q = q.rstrip('.: ') + '؟'
            k = nq(q)
            if k in seen: ex['مكرر'] += 1; continue
            seen.add(k)
            a0 = lead(a); l = nl(a0[2] if a0.startswith('ال') and len(a0) > 3 else a0[:1])  # «الرياض» ← ر
            if t == 'tf' or l not in LET or not letter_ok(a, l): l = ''
            row = [l, q, a, c, r.get('d') if r.get('d') in ('e', 'm', 'h', 'x') else 'm', t]
            if r.get('src'): row.append(r['src'])
            out.append(row); ex['أضيف'] += 1
    print('extra', dict(ex))
print('old', n_old, 'db', n_db - n_old, 'extra', len(out) - n_db, 'total', len(out))
print('skipped', dict(why))
print('types', collections.Counter(x[5] for x in out).most_common())
print('diff', collections.Counter(x[4] for x in out).most_common())
print('cats', collections.Counter(x[3] for x in out).most_common())
print('letter-game ready', sum(1 for x in out if x[0] and x[5] != 'tf'))
with open(OUT, 'w', encoding='utf-8') as f:
    f.write('/* بنك أسئلة ألفا جيمنج — %d سؤالاً\n   [الحرف، السؤال، الإجابة، التصنيف، الصعوبة e/m/h/x، النوع open/tf/guess/riddle/fill] */\nwindow.QBANK=[\n' % len(out))
    f.write(',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in out)); f.write('\n];\n')
