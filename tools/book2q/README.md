# book2q — أسئلة من الكتب عبر Gemini CLI

أداة تحوّل أي كتاب (PDF أو نص) إلى أسئلة مسابقات بصيغة ألفا جيمنج.
تكتب Gemini الأسئلة، والأداة تفحصها تلقائياً، وأنت تعتمدها بضغطة قبل أن تدخل اللعبة.

```
كتاب.pdf ─split─► أجزاء ─generate (Gemini)─► أسئلة خام ─check─► بانتظار المراجعة
          ─review.html─► ملف معتمد في data/extra/ ─build_qbank─► js/qbank.js
```

## المتطلبات

- Python 3 (بدون مكتبات إضافية)، و`pdftotext` لقراءة PDF
  (Windows: ثبّت poppler • Termux: `pkg install poppler` • أو `pip install pypdf`).
- [Gemini CLI](https://geminicli.com) مسجَّل الدخول: `npm i -g @google/gemini-cli` ثم `gemini` مرة واحدة لتسجيل الدخول.

## الخطوات

```bash
# 1) تقطيع الكتاب (4 صفحات لكل جزء)
python3 tools/book2q/book2q.py split "C:/Books/السيرة.pdf" --name sira --title "السيرة النبوية لابن هشام"

# 2) جرّب على جزأين أولاً، ثم شغّل الباقي (يكمل من حيث توقف لو انقطع)
python3 tools/book2q/book2q.py generate sira --limit 2 --count 8 --types open,tf,guess --category "سيرة وصحابة"
python3 tools/book2q/book2q.py generate sira

# 3) الفحص التلقائي
python3 tools/book2q/book2q.py check sira
```

4. افتح `tools/review.html` في المتصفح (أو `/tools/review.html` من الموقع) واختر `data/review/sira.json`.
   اختصارات: <kbd>A</kbd> قبول، <kbd>R</kbd> رفض، والأسهم للتنقل. تقدر تعدّل السؤال والإجابة والنوع والصعوبة والتصنيف.
   اضغط «💾 حفظ الملف المعتمد» وضع الملف الناتج في `data/extra/`.
5. أعد بناء البنك:
   ```bash
   python3 tools/build_qbank.py pb_data/data.db data/qbank-base-819.js js/qbank.js data/extra
   ```

## خيارات generate

| الخيار | المعنى | الافتراضي |
|---|---|---|
| `--count` | عدد الأسئلة لكل جزء | 8 |
| `--types` | الأنواع: `open,tf,guess,riddle,fill` | `open,tf,guess` |
| `--difficulty` | `e` / `m` / `h` / `x` أو وصف حر | منوّعة |
| `--category` | التصنيف المقترح | Gemini يختار |
| `--extra` | تعليمات صياغة إضافية، مثل: «أسئلة للأطفال 8–12 سنة» | — |
| `--gemini` | أمر Gemini، مثل `"gemini -m gemini-2.5-flash"` | `gemini` |
| `--limit` / `--delay` | عدد الأجزاء في هذا التشغيل / ثوانٍ بين الطلبات | الكل / 2 |

لتغيير الصياغة العامة عدّل `tools/book2q/prompt.md`.

## ماذا يفحص check؟

يرفض تلقائياً (ويذكر السبب في `data/review/<الاسم>.rejected.json`):

- **احتمال الاختلاق:** الاقتباس الذي قدّمه Gemini غير موجود في نص الكتاب.
- الإجابة غير موجودة في الاقتباس.
- إجابة أطول من 30 حرفاً، أو إجابة صح/خطأ ليست «نعم/لا»، أو إجابة «خمّن» ليست رقماً.
- سؤال يعتمد على النص («حسب النص…»).
- سؤال مكرر مع البنك الحالي أو مع سؤال سابق.

الفحص لا يضمن صحة المعلومة نفسها؛ يضمن فقط أنها **مذكورة في الكتاب**. لهذا تبقى المراجعة البشرية خطوة إلزامية.

## ملاحظات

- **PDF العربي:** أدوات استخراج النص تقلب أحياناً «لأ/لا» إلى «أل/ال». الأداة تصلح الحالة الشائعة («األول» ← «الأول») ومطابقتها تتجاهل هذا القلب.
- **الكتب الممسوحة ضوئياً** (صور) لا تحتوي نصاً؛ ستنبّهك الأداة، وتحتاج OCR أولاً.
- **حقوق النشر:** نصوص الكتب (`data/books/`) وملفات المراجعة (`data/review/`) محلية ولا تُرفع إلى GitHub. الذي يُنشر هو الأسئلة فقط مع اسم الكتاب والصفحة.
