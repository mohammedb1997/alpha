#!/usr/bin/env node
/*
 * يحوّل js/qbank.js إلى JSON لاستيراده في PocketBase على الجوال.
 * الاستخدام:  node tools/export_qbank_json.js [ملف_الإخراج]
 * الافتراضي:  phone/pb_seed/questions.json
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const out = process.argv[2] || path.join(ROOT, 'phone', 'pb_seed', 'questions.json');

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js', 'qbank.js'), 'utf8'), ctx);
const rows = ctx.window.QBANK;
if (!Array.isArray(rows) || !rows.length) throw new Error('QBANK فارغ أو غير موجود');

const data = rows.map(([letter, q, a, category, difficulty, type]) => ({
  letter, question: q, answer: a, category, difficulty: difficulty || 'm', type: type || 'open'
}));

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(data));
console.log(`✓ ${data.length} سؤالاً → ${path.relative(process.cwd(), out)}`);
