// Paste your links between the quotes.
// APK_URL: direct link to your APK file.
// PLAY_URL: your Play Store page. Once filled in, the APK button disappears.
const APK_URL = "";
const PLAY_URL = "";

(() => {
  // Don't offer a download inside the installed app.
  if (matchMedia('(display-mode: standalone)').matches || document.referrer.startsWith('android-app://')) return;
  const link = document.getElementById('getApp'), url = PLAY_URL || APK_URL;
  document.getElementById('appBox').hidden = false;
  if (!url) return;
  link.href = url;
  link.textContent = PLAY_URL ? '▶ Get it on Google Play' : '⬇ Download Android app (APK)';
  link.hidden = false;
  document.getElementById('appNote').textContent = PLAY_URL ? '' : 'Android may ask you to allow installs from your browser.';
})();
