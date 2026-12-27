// The signed-in person: what Google told us (cached on this device) and what they wrote on their profile.
// The profile itself (name, nickname, about, picture) lives in the synced store, so it follows the account.
import { h } from './ui.js';
import { getMe } from './store.js';

const UKEY = 'finzoid-user';

export function cachedUser() {
  try { return JSON.parse(localStorage.getItem(UKEY) || 'null'); } catch (e) { return null; }
}

// Ask Supabase who is signed in, keep the few fields the page needs, and tell the page.
export async function refreshUser() {
  let u = null;
  try { const { currentUser } = await import('./cloud.js'); u = await currentUser(); } catch (e) { return cachedUser(); }
  try {
    if (!u) localStorage.removeItem(UKEY);
    else {
      const m = u.user_metadata || {};
      localStorage.setItem(UKEY, JSON.stringify({
        email: u.email || '', name: m.full_name || m.name || '', pic: m.avatar_url || m.picture || '',
        via: (u.app_metadata && u.app_metadata.provider) || 'email', since: (u.created_at || '').slice(0, 10),
      }));
    }
  } catch (e) { /* private mode */ }
  window.dispatchEvent(new CustomEvent('finzoid-user'));
  return u ? cachedUser() : null;
}

// What to show: the person's own choices first, then Google's, then the email address.
export function who(me = getMe(), u = cachedUser()) {
  const p = me.profile || {};
  const name = (me.name || '').trim() || (u && u.name) || (u && u.email ? u.email.split('@')[0] : '');
  const pic = p.pic || (!p.noGooglePic && u && u.pic) || '';
  return { name, nick: (p.nick || '').trim(), bio: (p.bio || '').trim(), pic, email: u ? u.email : '', via: u ? u.via : '', since: u ? u.since : '', signedIn: !!u };
}

export function initials(name) {
  const w = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '?';
  return (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
}

// A round picture, or the person's initials on the accent colour when there is no picture.
export function avatar(w, size = 32) {
  const box = h('span', { class: 'av', style: { width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.38) + 'px' } });
  const fallback = () => { box.textContent = initials(w.name || w.email); box.classList.add('ini'); };
  if (w.pic) {
    const img = h('img', { src: w.pic, alt: '', referrerpolicy: 'no-referrer', width: size, height: size });
    img.addEventListener('error', () => { img.remove(); fallback(); });
    box.append(img);
  } else fallback();
  return box;
}

// A picture chosen by the person, cut to a centred square and made small enough to sync (about 20 KB).
export async function shrinkPicture(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error('Choose an image file (JPG, PNG or WebP).');
  if (file.size > 15e6) throw new Error('That image is larger than 15 MB. Choose a smaller one.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const S = 256, k = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, S);
    g.drawImage(img, (img.naturalWidth - k) / 2, (img.naturalHeight - k) / 2, k, k, 0, 0, S, S);
    return c.toDataURL('image/jpeg', 0.82);
  } finally { URL.revokeObjectURL(url); }
}
