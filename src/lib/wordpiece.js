// Splits text into the word pieces the meaning model reads (the uncased BERT WordPiece rules).
// vocab: array of pieces in id order. Returns ids with [CLS] first and [SEP] last, at most max long.
const isPunct = (c) => {
  const cp = c.codePointAt(0);
  if ((cp >= 33 && cp <= 47) || (cp >= 58 && cp <= 64) || (cp >= 91 && cp <= 96) || (cp >= 123 && cp <= 126)) return true;
  return /\p{P}/u.test(c);
};
const isCJK = (cp) => (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x2a6df) || (cp >= 0x2a700 && cp <= 0x2b73f)
  || (cp >= 0x2b740 && cp <= 0x2b81f) || (cp >= 0x2b820 && cp <= 0x2ceaf) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0x2f800 && cp <= 0x2fa1f);

function basic(text) {
  let t = '';
  for (const c of text) {
    const cp = c.codePointAt(0);
    if (cp === 0 || cp === 0xfffd || (/\p{C}/u.test(c) && !/[\t\n\r]/.test(c))) continue; // control characters
    if (/\s/.test(c)) t += ' ';
    else if (isCJK(cp)) t += ' ' + c + ' ';
    else t += c;
  }
  t = t.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '');
  const out = [];
  for (const w of t.split(' ')) {
    if (!w) continue;
    let cur = '';
    for (const c of w) { if (isPunct(c)) { if (cur) out.push(cur); out.push(c); cur = ''; } else cur += c; }
    if (cur) out.push(cur);
  }
  return out;
}

export function makeTokenizer(vocab) {
  const id = new Map(vocab.map((w, i) => [w, i]));
  const UNK = id.get('[UNK]'), CLS = id.get('[CLS]'), SEP = id.get('[SEP]');
  return function encode(text, max = 128) {
    const ids = [CLS];
    for (const w of basic(text)) {
      const chars = [...w];
      if (chars.length > 100) { ids.push(UNK); continue; }
      const pieces = [];
      let start = 0, bad = false;
      while (start < chars.length) {
        let end = chars.length, found = null;
        while (start < end) {
          const sub = (start > 0 ? '##' : '') + chars.slice(start, end).join('');
          if (id.has(sub)) { found = id.get(sub); break; }
          end--;
        }
        if (found == null) { bad = true; break; }
        pieces.push(found); start = end;
      }
      if (bad) ids.push(UNK); else ids.push(...pieces);
    }
    if (ids.length > max - 1) ids.length = max - 1;
    ids.push(SEP);
    return ids;
  };
}
