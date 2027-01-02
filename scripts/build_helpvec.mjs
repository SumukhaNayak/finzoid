// Writes public/helpmodel/vec.json: one meaning vector for every question the help panel knows (src/lib/helpcorpus.js).
// Run after changing guides, the glossary or helpcorpus.js:
//   npm i --no-save @huggingface/transformers@3   (once; it is not a dependency of the site)
//   node scripts/build_helpvec.mjs
// The panel embeds any question whose text changed since the last run by itself, so a stale file still works.
import fs from 'fs';
const T = await import(process.env.TJS || '@huggingface/transformers');
const { corpus } = await import('../src/lib/helpcorpus.js');
const embed = await T.pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', { dtype: 'q8' });
const items = [], scale = [], bytes = [];
for (const it of corpus()) for (const x of it.x) {
  const v = (await embed(x, { pooling: 'mean', normalize: true })).data;
  let m = 0; for (const a of v) m = Math.max(m, Math.abs(a));
  items.push([it.k, x]); scale.push(+(m / 127).toPrecision(6));
  for (const a of v) bytes.push(Math.round(a / m * 127));
}
const b64 = Buffer.from(Int8Array.from(bytes).buffer).toString('base64');
fs.writeFileSync(new URL('../public/helpmodel/vec.json', import.meta.url), JSON.stringify({ model: 'all-MiniLM-L6-v2 q8', dim: 384, items, scale, v: b64 }));
console.log('vectors', items.length);
