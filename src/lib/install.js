// "Install FinZoid" for phones and computers. Chrome and Edge give the page an install prompt (beforeinstallprompt),
// which a button can open directly. Where there is none (iPhone, Firefox, or Chrome before it decides the page is
// installable), the button shows the steps for that browser instead.
import { h } from './ui.js';

const APK = 'https://github.com/SumukhaNayak/finzoid/releases/latest/download/FinZoid.apk';
let deferred = null;
const listeners = new Set();
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; listeners.forEach((f) => f()); offer(); });

// On a phone, offer the install once (again after 7 days if the person says Not now).
function offer() {
  if (!/Android|iPhone|iPad/.test(navigator.userAgent) || installed()) return;
  let last = 0; try { last = +localStorage.getItem('finzoid-install-later') || 0; } catch (err) { /* private mode */ }
  if (Date.now() - last < 7 * 864e5 || document.querySelector('.install-bar')) return;
  setTimeout(() => {
    if (!deferred || document.querySelector('.install-bar')) return;
    const later = () => { try { localStorage.setItem('finzoid-install-later', String(Date.now())); } catch (err) { /* private mode */ } bar.remove(); };
    const bar = h('div', { class: 'toast install-bar', role: 'dialog' },
      h('img', { src: './brand/mark-dark.svg', alt: '', width: 34, height: 30 }),
      h('div', {}, h('b', {}, 'Install FinZoid'), h('div', { class: 'faint' }, 'Open it from your home screen like an app.')),
      h('button', { type: 'button', class: 'install-go', onclick: () => { bar.remove(); install(); } }, 'Install'),
      h('button', { type: 'button', class: 'install-later', onclick: later }, 'Not now'));
    document.body.append(bar);
  }, 4000);
}
window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((f) => f()); });

export const installed = () => !!window.Capacitor?.isNativePlatform?.() || window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function platform() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return /CriOS/.test(ua) ? 'ios-chrome' : 'ios';
  if (/Android/.test(ua)) return /SamsungBrowser/.test(ua) ? 'samsung' : /Firefox/.test(ua) ? 'android-firefox' : 'android';
  return /Firefox/.test(ua) ? 'desktop-firefox' : 'desktop';
}

const STEPS = {
  ios: ['Tap the Share button (the square with an arrow) at the bottom of Safari.', 'Scroll down and tap Add to Home Screen, then Add.'],
  'ios-chrome': ['Tap the Share button (the square with an arrow) at the top right, next to the address.', 'Tap Add to Home Screen, then Add. (If you do not see it, open this page in Safari and do the same.)'],
  android: ['Tap the three dots at the top right of Chrome.', 'Tap Add to home screen (on some phones it is called Install app), then Install.', 'If neither is there, scroll the menu: it is below Share and Find in page.'],
  samsung: ['Tap the menu (three lines) at the bottom right.', 'Tap Add page to, then Home screen (or the Install icon in the address bar).'],
  'android-firefox': ['Tap the three dots, then Install (or Add to Home screen).'],
  desktop: ['Click the install icon at the right end of the address bar (a small screen with an arrow).', 'Or open the browser menu (three dots), then Cast, save and share, then Install page as app.'],
  'desktop-firefox': ['Firefox on computers does not install web apps. Open FinZoid in Chrome or Edge and use the install icon in the address bar.'],
};

function steps() {
  const p = platform();
  const box = h('div', { class: 'install-steps' }, h('b', {}, 'Install FinZoid'),
    h('ol', {}, ...STEPS[p].map((s) => h('li', {}, s))),
    h('div', { class: 'faint' }, 'It opens full screen with the FinZoid icon, updates by itself and needs no download from outside the browser.'));
  if (p.startsWith('android') || p === 'samsung') {
    box.append(h('div', { class: 'faint' }, 'Prefer an app file? ', h('a', { href: APK }, 'Download the Android app (APK)'),
      '. Android will warn that it is not from the Play Store: allow installs from this source and choose Install anyway.'));
  }
  box.append(h('div', {}, h('a', { href: '#', onclick: (e) => { e.preventDefault(); box.remove(); } }, 'Close')));
  return box;
}

export async function install() {
  if (deferred) {
    const e = deferred; deferred = null;
    e.prompt();
    try { await e.userChoice; } catch (err) { /* closed */ }
    listeners.forEach((f) => f());
    return;
  }
  document.querySelectorAll('.install-steps').forEach((x) => x.remove());
  const box = steps(); box.classList.add('toast', 'install-toast');
  document.body.append(box);
}

// A button that hides itself once FinZoid runs as an installed app.
export function installButton(cls = 'theme-btn', label = 'Install app') {
  const b = h('button', { type: 'button', class: cls, title: 'Install FinZoid on this phone or computer', onclick: install }, label);
  const sync = () => { b.style.display = installed() ? 'none' : ''; };
  listeners.add(sync); sync();
  return b;
}
