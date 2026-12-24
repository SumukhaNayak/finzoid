// Builds the app icon and splash images for FinZoid from the site's logo.
import sharp from 'sharp';
const mark = (s) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${s}" height="${s}"><path d="M10 44 L20 36 L28 40 L38 22 L46 28 L54 14" fill="none" stroke="#ffa028" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="54" cy="14" r="4" fill="#ffa028"/></svg>`;
const bg = (w, h) => ({ create: { width: w, height: h, channels: 4, background: '#050608' } });
const icon = async (file, size, markSize) => sharp(bg(size, size)).composite([{ input: Buffer.from(mark(markSize)), gravity: 'center' }]).png().toFile(file);
await icon('assets/icon-only.png', 1024, 760);
await icon('assets/icon-foreground.png', 1024, 560);
await sharp(bg(1024, 1024)).png().toFile('assets/icon-background.png');
const word = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="300"><text x="700" y="200" font-family="Arial, sans-serif" font-size="150" font-weight="700" fill="#e8e6e1" text-anchor="middle" letter-spacing="6">FinZoid</text></svg>`;
for (const f of ['assets/splash.png', 'assets/splash-dark.png']) {
  await sharp(bg(2732, 2732)).composite([
    { input: Buffer.from(mark(520)), top: 860, left: 1106 },
    { input: Buffer.from(word), top: 1420, left: 666 },
  ]).png().toFile(f);
}
console.log('icons done');
