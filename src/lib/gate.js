// The sign-in page shown before the rest of FinZoid, when REQUIRE_SIGNIN is on and Google sign-in is
// switched on in Supabase. The legal page stays open, so the terms and privacy notice can be read first.
import { h } from './ui.js';
import { REQUIRE_SIGNIN } from '../config.js';
import { cloudOn, hasSavedSession, savedProviders, providers } from './cloud.js';
import { isApp } from './native.js';

const st = { on: false, user: false, email: false };

// Decide at once from what this device remembers, so a signed-in visitor never sees the page flash.
export function gateStart() {
  const c = savedProviders();
  st.on = !!(REQUIRE_SIGNIN && cloudOn() && c && c.google);
  st.email = !!(c && c.email);
  st.user = hasSavedSession() || new URLSearchParams(location.search).has('code');
}

// Then check with Supabase. Returns true when the answer changed and the page should be drawn again.
export async function gateCheck() {
  if (!REQUIRE_SIGNIN || !cloudOn()) return false;
  const before = gated();
  try {
    const c = await providers();
    st.on = c.google; st.email = c.email;
  } catch (e) { /* offline: keep what this device remembers */ }
  if (st.on) {
    try { const { currentUser } = await import('./cloud.js'); st.user = !!(await currentUser()); } catch (e) { st.user = hasSavedSession(); }
  }
  return gated() !== before;
}

export const gated = () => st.on && !st.user;

const G = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

let el = null;
export function showGate(error) {
  document.body.classList.add('gated');
  if (el) { if (error) el.querySelector('.gate-msg').textContent = error; return; }
  const msg = h('p', { class: 'gate-msg', role: 'alert' }, error || '');
  const gbtn = h('button', { type: 'button', class: 'gate-google' });
  gbtn.innerHTML = G + '<span>Continue with Google</span>';
  gbtn.addEventListener('click', async () => {
    msg.textContent = isApp() ? 'Opening Google in your browser…' : '';
    gbtn.disabled = true;
    try { const { signInGoogle } = await import('./cloud.js'); await signInGoogle(); }
    catch (e) { msg.textContent = 'Could not start Google sign-in: ' + (e.message || e); }
    finally { setTimeout(() => { gbtn.disabled = false; }, isApp() ? 1500 : 8000); }
  });
  let emailBox = null;
  if (st.email && !isApp()) {
    const em = h('input', { type: 'email', placeholder: 'you@example.com', 'aria-label': 'Email', autocomplete: 'email' });
    const send = h('button', { type: 'button', class: 'btn sm' }, 'Email me a link');
    send.addEventListener('click', async () => {
      if (!/^\S+@\S+\.\S+$/.test(em.value.trim())) { msg.textContent = 'Enter a valid email address.'; return; }
      send.disabled = true;
      try { const { signIn } = await import('./cloud.js'); sessionStorage.setItem('finzoid-after-login', location.hash); await signIn(em.value.trim()); msg.textContent = 'Done. Open the link in that email on this device to sign in.'; }
      catch (e) { msg.textContent = 'Could not send the email: ' + (e.message || e); send.disabled = false; }
    });
    emailBox = h('details', { class: 'gate-email' }, h('summary', {}, 'No Google account? Sign in with an email link'),
      h('div', { class: 'gate-erow' }, em, send));
  }
  el = h('div', { class: 'gate', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'gate-h' },
    h('div', { class: 'gate-card' },
      h('div', { class: 'gate-logo' },
        h('img', { class: 'brand-logo dark', src: './brand/logo-horizontal-dark.svg', alt: 'FinZoid by Sumukha', width: 210, height: 54 }),
        h('img', { class: 'brand-logo light', src: './brand/logo-horizontal-light.svg', alt: 'FinZoid by Sumukha', width: 210, height: 54 })),
      h('h1', { id: 'gate-h' }, 'Sign in to FinZoid'),
      h('p', { class: 'gate-lead' }, 'FinZoid is free. Sign in once to use the market pages, your portfolio, paper trading and the research tools. Your watchlist, holdings and paper account are then saved to your account and appear on every device where you sign in.'),
      gbtn,
      isApp() ? h('p', { class: 'gate-note' }, 'Google opens in your browser and then brings you back to the app.') : null,
      emailBox, msg,
      h('ul', { class: 'gate-list' },
        h('li', {}, 'Indian market prices, delayed by up to 15 minutes, with daily data back to 2015'),
        h('li', {}, 'Portfolio checks: returns, risk, signals and a downloadable report'),
        h('li', {}, 'Paper trading with Rs 10 lakh of practice money, India and US')),
      h('p', { class: 'gate-foot' }, 'FinZoid keeps your email address, the name on your Google account and what you save here, nothing more. ',
        h('a', { href: '#/legal' }, 'Terms and privacy'), ' · Made by Sumukha K Nayak')));
  document.body.append(el);
}

export function hideGate() {
  document.body.classList.remove('gated');
  if (el) { el.remove(); el = null; }
}
