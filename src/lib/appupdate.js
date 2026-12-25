// In-app updates for the Android app (no Play Store). On every start the app reads data/app_version.json from the
// website; when it lists a higher versionCode than the installed app, a banner offers the update. "Update" downloads
// the APK inside the app and opens Android's install screen; if that fails, the download link opens in the browser.
import { registerPlugin } from '@capacitor/core';
import { isApp } from './native.js';
import { REMOTE_SITE } from '../config.js';
import { h } from './ui.js';

const AppUpdate = registerPlugin('AppUpdate');

export async function checkUpdate() {
  if (!isApp() || !window.Capacitor || window.Capacitor.getPlatform() !== 'android') return;
  let info, v;
  try {
    info = await AppUpdate.info();
    const r = await fetch(`${REMOTE_SITE.replace(/\/?$/, '/')}data/app_version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    v = await r.json();
  } catch (e) { return; }
  if (!v || !(+v.code > +info.code) || !v.apk) return;
  if (sessionStorage.getItem('finzoid-update-later') === String(v.code)) return;
  showBanner(v);
}

function showBanner(v) {
  if (document.querySelector('.update-bar')) return;
  const msg = h('div', { class: 'update-msg' }, v.notes || '');
  const status = h('div', { class: 'update-status' });
  const btnU = h('button', { type: 'button', class: 'btn sm primary' }, 'Update');
  const btnL = h('button', { type: 'button', class: 'btn sm ghost' }, 'Later');
  const bar = h('div', { class: 'update-bar', role: 'dialog', 'aria-label': 'App update' },
    h('b', {}, `FinZoid ${v.name} is available`), msg, status, h('div', { class: 'update-btns' }, btnU, btnL));
  document.body.append(bar);
  btnL.onclick = () => { sessionStorage.setItem('finzoid-update-later', String(v.code)); bar.remove(); };
  const fallback = async (why) => {
    status.textContent = `${why} Opening the download page instead…`;
    try { const { Browser } = await import('@capacitor/browser'); await Browser.open({ url: v.apk }); } catch (e) { window.open(v.apk, '_blank'); }
  };
  let downloaded = false;
  btnU.onclick = async () => {
    btnU.disabled = true; btnL.disabled = true;
    try {
      if (!downloaded) {
        status.textContent = 'Downloading…';
        const sub = await AppUpdate.addListener('progress', (p) => { status.textContent = p.pct >= 0 ? `Downloading… ${p.pct}%` : `Downloading… ${(p.bytes / 1048576).toFixed(1)} MB`; });
        try { await AppUpdate.download({ url: v.apk }); } finally { sub.remove(); }
        downloaded = true;
      }
      status.textContent = 'Opening the installer…';
      const r = await AppUpdate.install();
      if (r && r.needsPermission) {
        status.textContent = 'Allow FinZoid to install apps on the screen that opened, come back, then tap Update again. Your data stays.';
        btnU.textContent = 'Update';
      } else status.textContent = 'Tap Install on Android\'s screen. FinZoid keeps your watchlist, portfolio and settings.';
    } catch (e) {
      await fallback(`${e && e.message ? e.message : 'The download did not work.'}`);
    }
    btnU.disabled = false; btnL.disabled = false;
  };
}
