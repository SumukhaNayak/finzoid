// Renders the SVG list written by make_brand.py to PNG files.
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
for (const [src, out, w, h] of jobs) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const svg = fs.readFileSync(src);
  const meta = await sharp(svg).metadata();
  const density = Math.min(2400, Math.ceil(72 * Math.max(w / meta.width, h / meta.height) * 1.02));
  await sharp(svg, { density }).resize(w, h, { fit: 'fill' }).png({ compressionLevel: 9 }).toFile(out);
}
console.log('rendered', jobs.length);
