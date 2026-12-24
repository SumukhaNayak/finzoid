// Share preview image (1200x630) shown when a FinZoid link is posted on WhatsApp, LinkedIn or X.
import sharp from 'sharp';
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
<rect width="1200" height="630" fill="#050608"/>
<g stroke="#1a1f27" stroke-width="1">${Array.from({ length: 12 }, (_, i) => `<line x1="0" y1="${60 + i * 50}" x2="1200" y2="${60 + i * 50}"/>`).join('')}</g>
<polyline points="80,470 220,390 330,430 470,280 590,340 720,210 850,260 980,150 1120,190" fill="none" stroke="#ffa028" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"/>
<text x="80" y="150" font-family="Arial, Helvetica, sans-serif" font-size="96" font-weight="700" fill="#e7eaf0">Fin<tspan fill="#ffa028">Zoid</tspan></text>
<text x="84" y="205" font-family="Arial, Helvetica, sans-serif" font-size="34" fill="#8b95a5">by Sumukha K Nayak</text>
<text x="80" y="560" font-family="Arial, Helvetica, sans-serif" font-size="30" fill="#c3c9d4">Volatility · Credit risk · Market risk · Valuation · News sentiment · Free NSE data</text>
</svg>`;
await sharp(Buffer.from(svg)).png().toFile('public/og-image.png');
console.log('ok');
