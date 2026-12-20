/// <reference path="../pb_data/types.d.ts" />
// يستورد pb_seed/questions.json (يُشغَّل PocketBase من مجلده فيكون المسار نسبياً له).
migrate((app) => {
  const raw = $os.readFile("pb_seed/questions.json");
  const rows = JSON.parse(toString(raw));
  const col = app.findCollectionByNameOrId("questions");
  for (const r of rows) {
    const rec = new Record(col);
    rec.set("letter", r.letter);
    rec.set("question", r.question);
    rec.set("answer", r.answer);
    rec.set("category", r.category);
    rec.set("difficulty", r.difficulty);
    rec.set("type", r.type);
    rec.set("active", true);
    app.saveNoValidate(rec);
  }
  console.log("seeded questions:", rows.length);
}, (app) => {
  app.db().newQuery("DELETE FROM questions").execute();
});
