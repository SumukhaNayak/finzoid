// Bridges for the installed Android/iOS app. On the website these fall back to normal browser behaviour.

export const isApp = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

// Save a text file. Website: normal download. App: write to the app's cache and open the share sheet,
// so the user can save it to Files or Drive, or send it on.
export async function saveText(name, text, mime = 'text/plain') {
  if (!isApp()) {
    const blob = new Blob([text], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    return;
  }
  const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  const res = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
  await Share.share({ title: name, files: [res.uri], dialogTitle: 'Save or share ' + name });
}

// In the app, open outside links in an in-app browser tab instead of replacing FinZoid.
export function wireExternalLinks() {
  if (!isApp()) return;
  document.addEventListener('click', async (e) => {
    const a = e.target.closest && e.target.closest('a[href^="http"]');
    if (!a) return;
    e.preventDefault();
    const { Browser } = await import('@capacitor/browser');
    Browser.open({ url: a.href });
  }, true);
}
