/// <reference path="../pb_data/types.d.ts" />
// مجموعة الأسئلة: قراءة عامة (للموقع)، والتعديل من لوحة الإدارة فقط.
migrate((app) => {
  const collection = new Collection({
    type: "base",
    name: "questions",
    listRule: "",
    viewRule: "",
    createRule: null,
    updateRule: null,
    deleteRule: null,
    fields: [
      { name: "letter", type: "text", required: true, max: 4 },
      { name: "question", type: "text", required: true, max: 2000 },
      { name: "answer", type: "text", required: true, max: 500 },
      { name: "category", type: "text", required: true, max: 60 },
      { name: "difficulty", type: "select", required: true, maxSelect: 1, values: ["e", "m", "h", "x"] },
      { name: "type", type: "select", required: true, maxSelect: 1, values: ["open", "tf", "guess", "riddle", "fill"] },
      { name: "active", type: "bool" },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: [
      "CREATE INDEX idx_questions_category ON questions (category)",
      "CREATE INDEX idx_questions_letter ON questions (letter)",
    ],
  });
  app.save(collection);
}, (app) => {
  app.delete(app.findCollectionByNameOrId("questions"));
});
