// Sign-in (Supabase: Google, or a one-time email link) that syncs the watchlist, portfolio and paper account
// across devices. Does nothing unless SUPABASE_URL and SUPABASE_ANON_KEY are set in config.js.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';
import { getMe, setMe } from './store.js';
import { isApp } from './native.js';

// The app gets the Google result back through this address (intent filter in AndroidManifest.xml).
export const APP_CALLBACK = 'in.sumukha.finzoid://auth';
const REF = SUPABASE_URL ? new URL(SUPABASE_URL).hostname.split('.')[0] : '';
const CFG_KEY = 'finzoid-auth-cfg';

// A saved session exists on this device (checked without loading the sign-in library).
export const hasSavedSession = () => { try { return !!localStorage.getItem(`sb-${REF}-auth-token`); } catch (e) { return false; } };

// Which sign-in methods are switched on in Supabase. Remembered, so the answer is ready at the next start.
export const savedProviders = () => { try { return JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); } catch (e) { return null; } };
export async function providers() {
  if (!cloudOn()) return { google: false, email: false };
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4000);
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY }, signal: ctl.signal });
    const j = await r.json();
    const c = { google: !!(j.external && j.external.google), email: !!(j.external && j.external.email) };
    localStorage.setItem(CFG_KEY, JSON.stringify(c));
    return c;
  } finally { clearTimeout(t); }
}

export const cloudOn = () => !!(SUPABASE_URL && SUPABASE_ANON_KEY);
let clientP = null;
function client() {
  if (!clientP) clientP = import('@supabase/supabase-js').then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true } }));
  return clientP;
}

export async function currentUser() {
  if (!cloudOn()) return null;
  const sb = await client();
  const { data } = await sb.auth.getSession();
  // back from Google or the email link: drop ?code=... from the address and open the page the user wanted
  if (new URLSearchParams(location.search).has('code')) {
    const back = sessionStorage.getItem('finzoid-after-login');
    sessionStorage.removeItem('finzoid-after-login');
    history.replaceState(null, '', location.pathname + (data.session ? (back !== null ? back : '#/me/settings') : location.hash));
    if (data.session) window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
  return data.session?.user || null;
}

export async function signIn(email) {
  const sb = await client();
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: (window.Capacitor ? 'https://sumukhanayak.github.io/finzoid/' : location.origin + location.pathname) } });
  if (error) throw error;
}

// Google. Website: the page goes to Google and comes back here. App: Google opens in the browser,
// and Android hands the result back to the app through APP_CALLBACK (see listenAppSignIn).
export async function signInGoogle() {
  const sb = await client();
  if (isApp()) {
    const { data, error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: APP_CALLBACK, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } } });
    if (error) throw error;
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url: data.url });
    return;
  }
  sessionStorage.setItem('finzoid-after-login', location.hash);
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
  if (error) throw error;
}

export async function listenAppSignIn() {
  if (!isApp() || !cloudOn()) return;
  const { App } = await import('@capacitor/app');
  App.addListener('appUrlOpen', async ({ url }) => {
    if (!url || !url.startsWith(APP_CALLBACK)) return;
    import('@capacitor/browser').then(({ Browser }) => Browser.close()).catch(() => {});
    const q = new URLSearchParams(url.split('?')[1] || '');
    const code = q.get('code');
    if (!code) { authChanged(q.get('error_description') || 'Sign-in was cancelled.'); return; }
    try {
      const sb = await client();
      const { error } = await sb.auth.exchangeCodeForSession(code);
      if (error) throw error;
      await startSync();
      authChanged();
    } catch (e) { authChanged(e.message || String(e)); }
  });
}

const authChanged = (error) => window.dispatchEvent(new CustomEvent('finzoid-auth', { detail: { error } }));

// Save the latest changes first, then sign out and clear this device, so the next person here starts empty.
export async function signOut() {
  const sb = await client();
  try { const { data } = await sb.auth.getSession(); if (data.session) await push(sb, data.session.user); } catch (e) { /* offline: the saved copy stays as it was */ }
  await sb.auth.signOut();
  try { ['finzoid-me', 'finzoid-me-at', 'finzoid-user'].forEach((k) => localStorage.removeItem(k)); } catch (e) { /* private mode */ }
  window.dispatchEvent(new CustomEvent('finzoid-me'));
  window.dispatchEvent(new CustomEvent('finzoid-user'));
  authChanged();
}

const pick = (m) => ({ name: m.name, profile: m.profile, watch: m.watch, port: m.port, lab: m.lab, paper: m.paper, alerts: m.alerts });

// Pull the saved copy (newer one wins) and then keep pushing local changes.
let pushing = false;
export async function startSync() {
  const user = await currentUser();
  if (!user) return null;
  const sb = await client();
  const { data } = await sb.from('finzoid_profiles').select('data, updated_at').eq('user_id', user.id).maybeSingle();
  const localAt = localStorage.getItem('finzoid-me-at') || '';
  if (data && data.updated_at > localAt) {
    setMe(pick(data.data || {}));
    localStorage.setItem('finzoid-me-at', data.updated_at);
  } else {
    await push(sb, user);
  }
  if (!pushing) {
    pushing = true;
    let t = null;
    window.addEventListener('finzoid-me', () => { clearTimeout(t); t = setTimeout(async () => { const u = await currentUser().catch(() => null); if (u) push(sb, u); }, 1500); });
  }
  return user;
}

async function push(sb, user) {
  const at = new Date().toISOString();
  const { error } = await sb.from('finzoid_profiles').upsert({ user_id: user.id, data: pick(getMe()), updated_at: at });
  if (!error) localStorage.setItem('finzoid-me-at', at);
}
