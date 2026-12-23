const db = typeof SUPABASE_URL === 'string' && SUPABASE_URL && SUPABASE_KEY && window.supabase
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;
async function currentUser() {
  if (!db) return null;
  const { data } = await db.auth.getSession();
  return data.session?.user ?? null;
}

// Free on-device videos per day, counted in this browser.
let FREE_PER_DAY = 5;
function freeUsed() {
  try {
    const v = JSON.parse(localStorage.getItem('freeVideos'));
    return v?.day === new Date().toDateString() ? v.count : 0;
  } catch { return 0; }
}
const freeLeft = () => isPro() ? FREE_PER_DAY : Math.max(0, FREE_PER_DAY - freeUsed());
function useFree() {
  if (isPro()) return;
  try { localStorage.setItem('freeVideos', JSON.stringify({day: new Date().toDateString(), count: freeUsed() + 1})); } catch {}
}
const LIMIT_MSG = 'Today\'s daily limit is completed. Get Pro under Plans, or come back tomorrow.';

// On-device video history. Videos expire after 24 hours.
const DAY_MS = 24 * 60 * 60 * 1000;
async function store(mode, action) {
  const open = indexedDB.open('clipspark', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('videos', {keyPath: 'id'});
  const dbx = await new Promise((ok, no) => { open.onsuccess = () => ok(open.result); open.onerror = () => no(open.error); });
  try {
    const tx = dbx.transaction('videos', mode), req = action(tx.objectStore('videos'));
    await new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => no(tx.error); });
    return req.result;
  } finally { dbx.close(); }
}
const historyDelete = id => store('readwrite', s => s.delete(id));
const historyAdd = blob => store('readwrite', s => s.put({id: Date.now(), blob}));
async function historyList() {
  const all = await store('readonly', s => s.getAll());
  const old = all.filter(v => Date.now() - v.id >= DAY_MS);
  for (const v of old) await historyDelete(v.id);
  return all.filter(v => !old.includes(v)).reverse();
}

// Pro plan: the expiry date comes from the server, so it switches off by itself.
let proUntil = 0;
const isPro = () => proUntil > Date.now();
async function loadPlan() {
  const user = await currentUser();
  proUntil = 0;
  if (user && db.from) {
    const { data } = await db.from('subscriptions').select('expires_at').eq('user_id', user.id).maybeSingle();
    if (data) proUntil = Date.parse(data.expires_at);
  }
  dispatchEvent(new Event('plan'));
}
const leftText = () => isPro()
  ? `Pro: unlimited videos until ${new Date(proUntil).toLocaleDateString()}`
  : freeLeft() ? `${freeLeft()}/${FREE_PER_DAY} free videos left today` : '🚫 Today\'s daily limit is completed';
// Values the admin can change.
async function loadSettings() {
  if (!db?.from) return;
  const { data } = await db.from('settings').select('*').maybeSingle();
  if (!data) return;
  FREE_PER_DAY = data.free_limit;
  const put = (id, text) => { const e = document.getElementById(id); if (e) e.textContent = text; };
  put('freeText', `${data.free_limit} photo videos or shorts a day.`);
  put('mPrice', data.monthly_price); put('yPrice', data.yearly_price); put('notice', data.notice);
  dispatchEvent(new Event('plan'));
}
loadSettings();
loadPlan();
db?.auth.onAuthStateChange?.(() => setTimeout(loadPlan));
