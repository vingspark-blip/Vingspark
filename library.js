const el = id => document.getElementById(id);
const note = t => el('libMsg').textContent = t;

async function loadLibrary() {
  if (!db) return note('Login is not set up yet. Add your Supabase values to config.js.');
  const user = await currentUser();
  el('auth').hidden = !!user; el('mine').hidden = !user;
  if (!user) return;
  el('who').textContent = user.email;
  const bucket = db.storage.from('videos');
  const { data, error } = await bucket.list(user.id, { sortBy: { column: 'name', order: 'desc' } });
  if (error) return note(error.message);
  const expired = data.filter(f => Date.now() - parseInt(f.name, 10) >= DAY_MS);
  if (expired.length) await bucket.remove(expired.map(f => user.id + '/' + f.name));
  const cards = data.filter(f => !expired.includes(f)).map(file => {
    const path = user.id + '/' + file.name;
    const card = document.createElement('div'); card.className = 'card';
    const title = document.createElement('p');
    title.textContent = new Date(parseInt(file.name, 10)).toLocaleString();
    const open = document.createElement('button'); open.textContent = 'Download';
    open.onclick = async () => {
      const { data, error } = await bucket.createSignedUrl(path, 60, { download: true });
      error ? note(error.message) : location.assign(data.signedUrl);
    };
    const del = document.createElement('button'); del.textContent = 'Delete';
    del.onclick = async () => {
      if (!confirm('Delete this video?')) return;
      const { error } = await bucket.remove([path]);
      error ? note(error.message) : loadLibrary();
    };
    card.append(title, open, ' ', del);
    return card;
  });
  el('videos').replaceChildren(...cards);
  note(cards.length ? '' : 'No saved videos yet.');
}

async function sign(method) {
  if (!db) return;
  const email = el('email').value.trim(), password = el('password').value;
  if (!email || password.length < 6) return note('Enter your email and a password of 6 or more characters.');
  if (method === 'signUp' && !/^[a-z0-9.]+@gmail\.com$/i.test(email)) return note('Use a Gmail address (without +).');
  note('Please wait…');
  const { data, error } = await db.auth[method]({ email, password });
  if (error) return note(/database error/i.test(error.message) ? 'This Gmail may already have an account. Try Log in or Forgot password.' : error.message);
  if (!data.session) return note('Check your email to confirm your account.');
  el('password').value = '';
  loadLibrary();
}
el('login').onclick = () => sign('signInWithPassword');
el('signup').onclick = () => sign('signUp');
el('logout').onclick = async () => { await db.auth.signOut(); el('videos').replaceChildren(); note(''); loadLibrary(); };
loadLibrary();

el('forgot').onclick = async () => {
  if (!db) return;
  const email = el('email').value.trim();
  if (!email) return note('Enter your email first.');
  const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  note(error ? error.message : 'If that account exists, a reset link has been sent.');
};
// Opened from the reset link: ask for a new password.
db?.auth.onAuthStateChange(event => {
  if (event !== 'PASSWORD_RECOVERY') return;
  setTimeout(async () => {
    const password = prompt('Enter a new password (6 or more characters)');
    if (!password) return;
    const { error } = await db.auth.updateUser({ password });
    alert(error ? error.message : 'Password changed.');
  });
});

el('showPass').onchange = e => el('password').type = e.target.checked ? 'text' : 'password';
el('google').onclick = async () => {
  if (!db) return note('Login is not set up yet.');
  const { error } = await db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
  if (error) note(error.message);
};
