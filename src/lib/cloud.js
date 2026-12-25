// Optional sign-in (Supabase magic link) that syncs My FinZoid settings across devices.
// Does nothing unless SUPABASE_URL and SUPABASE_ANON_KEY are set in config.js.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';
import { getMe, setMe } from './store.js';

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
  // after the email link: drop ?code=... from the address and open My FinZoid
  if (new URLSearchParams(location.search).has('code')) {
    history.replaceState(null, '', location.pathname + (data.session ? '#/me/settings' : location.hash));
    if (data.session) window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
  return data.session?.user || null;
}

export async function signIn(email) {
  const sb = await client();
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: (window.Capacitor ? 'https://sumukhanayak.github.io/finzoid/' : location.origin + location.pathname) } });
  if (error) throw error;
}

export async function signOut() {
  const sb = await client();
  await sb.auth.signOut();
}

const pick = (m) => ({ name: m.name, watch: m.watch, port: m.port, lab: m.lab, paper: m.paper, alerts: m.alerts });

// Pull the saved copy (newer one wins) and then keep pushing local changes.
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
  let t = null;
  window.addEventListener('finzoid-me', () => { clearTimeout(t); t = setTimeout(() => push(sb, user), 1500); });
  return user;
}

async function push(sb, user) {
  const at = new Date().toISOString();
  const { error } = await sb.from('finzoid_profiles').upsert({ user_id: user.id, data: pick(getMe()), updated_at: at });
  if (!error) localStorage.setItem('finzoid-me-at', at);
}
