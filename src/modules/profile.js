// Your profile: name, nickname, a few words about you, a picture, and signing out.
import { h } from '../lib/ui.js';
import { getMe, setMe } from '../lib/store.js';
import { cachedUser, refreshUser, who, avatar, shrinkPicture } from '../lib/profile.js';

export const meta = { title: 'Your profile', sub: '', tabs: [['me', 'Profile']] };

const LIM = { name: 40, nick: 24, bio: 280 };
const longDate = (d) => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');

export async function render(root) {
  let u = cachedUser();
  refreshUser().then((x) => { if (JSON.stringify(x) !== JSON.stringify(u)) { u = x; paintCard(); paintPicBtns(); paintAcct(); } }).catch(() => {});

  const me0 = getMe();
  const p0 = me0.profile || {};
  // the draft being edited; nothing is saved until Save is pressed
  const draft = { name: me0.name || '', nick: p0.nick || '', bio: p0.bio || '', pic: p0.pic || '', noGooglePic: !!p0.noGooglePic };
  const view = () => who({ name: draft.name, profile: draft }, u);

  // the card on the left
  const card = h('section', { class: 'pf-card corners' });
  function paintCard() {
    const w = view(), me = getMe();
    const nHold = (me.lab && Array.isArray(me.lab.h) ? me.lab.h.length : 0);
    const nTrades = ['in', 'us'].reduce((a, m) => a + ((me.paper && me.paper[m] && me.paper[m].fills) ? me.paper[m].fills.length : 0), 0);
    card.innerHTML = '';
    card.append(
      h('div', { class: 'pf-top' }, h('span', {}, 'FinZoid member'), h('span', {}, w.since ? 'since ' + longDate(w.since) : '')),
      h('div', { class: 'pf-id' }, avatar(w, 112),
        h('div', { class: 'pf-names' },
          h('h2', {}, w.name || 'Your name'),
          w.nick ? h('div', { class: 'pf-nick' }, '@' + w.nick) : h('div', { class: 'pf-nick faint' }, 'no nickname yet'))),
      h('p', { class: 'pf-bio' + (w.bio ? '' : ' faint') }, w.bio || 'A few words about you will show here.'),
      h('dl', { class: 'pf-facts' },
        h('div', {}, h('dt', {}, 'Watchlist'), h('dd', { class: 'num' }, String((me.watch || []).length))),
        h('div', {}, h('dt', {}, 'Holdings'), h('dd', { class: 'num' }, String(nHold))),
        h('div', {}, h('dt', {}, 'Paper trades'), h('dd', { class: 'num' }, String(nTrades)))),
      h('div', { class: 'pf-acct' },
        w.signedIn ? h('span', {}, `Signed in ${w.via === 'google' ? 'with Google' : 'by email link'} as `, h('b', {}, w.email)) : h('span', {}, 'Not signed in. Your profile is kept in this browser only.')));
  }
  paintCard();

  // the form on the right
  const field = (label, hint, el, count) => h('label', { class: 'pf-f' }, h('span', { class: 'l' }, label, count || null), el, hint ? h('span', { class: 'hint' }, hint) : null);
  const counter = (k) => h('span', { class: 'cnt num' }, `${draft[k].length} / ${LIM[k]}`);
  const cName = counter('name'), cNick = counter('nick'), cBio = counter('bio');
  const iName = h('input', { type: 'text', maxlength: LIM.name, value: draft.name, placeholder: (u && u.name) || 'Your full name', autocomplete: 'name' });
  const iNick = h('input', { type: 'text', maxlength: LIM.nick, value: draft.nick, placeholder: 'for example nifty_watcher', autocomplete: 'nickname', spellcheck: 'false' });
  const iBio = h('textarea', { rows: 4, maxlength: LIM.bio, placeholder: 'For example: student learning how markets and risk work, mostly long-term index investing.' }, draft.bio);
  const msg = h('div', { class: 'pf-msg', role: 'status' });
  const bind = (el, k, c, clean = (v) => v) => el.addEventListener('input', () => {
    const v = clean(el.value);
    if (v !== el.value) el.value = v;
    draft[k] = v; c.textContent = `${v.length} / ${LIM[k]}`; msg.textContent = ''; paintCard();
  });
  bind(iName, 'name', cName);
  bind(iNick, 'nick', cNick, (v) => v.replace(/\s+/g, '_').replace(/[^A-Za-z0-9._-]/g, ''));
  bind(iBio, 'bio', cBio);

  const file = h('input', { type: 'file', accept: 'image/*', class: 'pf-file' });
  file.addEventListener('change', async () => {
    const f = file.files && file.files[0];
    file.value = '';
    if (!f) return;
    msg.textContent = 'Preparing the picture…';
    try { draft.pic = await shrinkPicture(f); draft.noGooglePic = false; msg.textContent = 'Picture ready. Press Save to keep it.'; paintCard(); paintPicBtns(); }
    catch (e) { msg.textContent = e.message || 'Could not read that picture.'; }
  });
  const picBtns = h('div', { class: 'pf-picbtns' });
  function paintPicBtns() {
    picBtns.innerHTML = '';
    picBtns.append(h('button', { type: 'button', class: 'btn', onclick: () => file.click() }, draft.pic ? 'Choose another picture' : 'Upload a picture'));
    if (u && u.pic && (draft.pic || draft.noGooglePic)) picBtns.append(h('button', { type: 'button', class: 'btn ghost', onclick: () => { draft.pic = ''; draft.noGooglePic = false; paintCard(); paintPicBtns(); } }, 'Use my Google picture'));
    if (draft.pic || (u && u.pic && !draft.noGooglePic)) picBtns.append(h('button', { type: 'button', class: 'btn ghost', onclick: () => { draft.pic = ''; draft.noGooglePic = true; paintCard(); paintPicBtns(); } }, 'Remove picture'));
  }
  paintPicBtns();

  const save = () => {
    const name = draft.name.trim(), nick = draft.nick.replace(/^[._-]+|[._-]+$/g, ''), bio = draft.bio.trim();
    if (nick && nick.length < 3) { msg.textContent = 'A nickname needs at least 3 letters or numbers.'; return; }
    try {
      setMe({ name, profile: { nick, bio, pic: draft.pic, noGooglePic: draft.noGooglePic, at: new Date().toISOString() } });
    } catch (e) { msg.textContent = 'Could not save on this device: ' + (e.message || e); return; }
    draft.nick = nick; iNick.value = nick;
    msg.textContent = u ? 'Saved. It will show on your other devices too.' : 'Saved in this browser.';
    paintCard();
  };

  const form = h('section', { class: 'pf-form' },
    h('h3', { class: 'pf-h' }, 'Edit your profile'),
    h('div', { class: 'pf-f' }, h('span', { class: 'l' }, 'Picture'), picBtns, file, h('span', { class: 'hint' }, 'A square crop from the centre is kept, 256 by 256 pixels.')),
    field('Name', 'Shown on your profile and at the top of your watchlist.', iName, cName),
    field('Nickname', 'Letters, numbers, dots, dashes and underscores. 3 to 24 characters.', iNick, cNick),
    field('About you', null, iBio, cBio),
    h('div', { class: 'pf-save' }, h('button', { type: 'button', class: 'btn primary', onclick: save }, 'Save profile'), msg));

  // account
  const outMsg = h('div', { class: 'pf-msg', role: 'status' });
  const outBtn = h('button', { type: 'button', class: 'btn pf-out' }, 'Sign out');
  outBtn.addEventListener('click', async () => {
    outBtn.disabled = true; outMsg.textContent = 'Saving your data and signing out…';
    try { const { signOut } = await import('../lib/cloud.js'); await signOut(); }
    catch (e) { outMsg.textContent = 'Could not sign out: ' + (e.message || e); outBtn.disabled = false; }
  });
  const acct = h('section', { class: 'pf-account' });
  function paintAcct() {
    acct.innerHTML = '';
    acct.append(h('div', {},
      h('h3', { class: 'pf-h' }, 'Account'),
      h('p', {}, u ? 'Your watchlist, holdings, paper trades and this profile are saved to your account. Signing out removes them from this device; they come back when you sign in again.'
        : 'You are not signed in, so this profile is kept in this browser only.')),
    h('div', { class: 'pf-acts' }, u ? outBtn : h('a', { class: 'btn primary', href: '#/me/settings' }, 'Sign in'),
      h('a', { class: 'btn ghost', href: '#/me/settings' }, 'Backup and settings'), outMsg));
  }
  paintAcct();

  root.append(h('div', { class: 'pf' }, card, form, acct));
}
