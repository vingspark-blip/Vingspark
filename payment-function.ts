// Supabase Edge Function named "payment". Turn "Verify JWT" OFF for it
// (this code checks the user itself, and Razorpay's webhook has no login).
// Secrets to add: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET
// Prices come from the admin settings table (admin.sql).

const env = name => Deno.env.get(name);
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json'
};
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });

async function hmac(secret, text) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(text));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function database(path, body) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  const res = await fetch(env('SUPABASE_URL') + '/rest/v1/' + path, {
    method: 'POST',
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error('Database error: ' + await res.text());
}
async function prices() {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  const res = await fetch(env('SUPABASE_URL') + '/rest/v1/settings?select=monthly_price,yearly_price', {
    headers: { apikey: key, Authorization: 'Bearer ' + key }
  });
  if (!res.ok) throw new Error('Could not read prices');
  const [s] = await res.json();
  return { monthly: s.monthly_price * 100, yearly: s.yearly_price * 100 }; // paise
}
const activate = (order, payment) => database('rpc/grant_plan', { p_order: order, p_payment: payment });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const raw = await req.text();

    // 1. Razorpay webhook: activates even if the user closes the page after paying
    const hook = req.headers.get('x-razorpay-signature');
    if (hook) {
      if (hook !== await hmac(env('RAZORPAY_WEBHOOK_SECRET'), raw)) return reply({ error: 'Bad signature' }, 401);
      const event = JSON.parse(raw);
      if (event.event === 'order.paid')
        await activate(event.payload.order.entity.id, event.payload.payment.entity.id);
      return reply({ ok: true });
    }

    const who = await fetch(env('SUPABASE_URL') + '/auth/v1/user', {
      headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: req.headers.get('authorization') ?? '' }
    });
    if (!who.ok) return reply({ error: 'Please log in first.' }, 401);
    const user = await who.json();
    const body = JSON.parse(raw);

    // 2. Start a payment. The price is decided here, never by the browser.
    if (body.action === 'order') {
      const PRICES = await prices();
      if (!Object.hasOwn(PRICES, body.plan)) return reply({ error: 'Unknown plan' }, 400);
      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: 'Basic ' + btoa(env('RAZORPAY_KEY_ID') + ':' + env('RAZORPAY_KEY_SECRET')),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ amount: PRICES[body.plan], currency: 'INR' })
      });
      if (!res.ok) return reply({ error: 'Could not start the payment.' }, 502);
      const order = await res.json();
      await database('payments', { order_id: order.id, user_id: user.id, plan: body.plan, amount: order.amount });
      return reply({ order_id: order.id, amount: order.amount, key_id: env('RAZORPAY_KEY_ID') });
    }

    // 3. Confirm a payment
    if (body.action === 'verify') {
      const expected = await hmac(env('RAZORPAY_KEY_SECRET'), body.order_id + '|' + body.payment_id);
      if (body.signature !== expected) return reply({ error: 'Payment could not be verified.' }, 400);
      await activate(body.order_id, body.payment_id);
      return reply({ ok: true });
    }
    return reply({ error: 'Unknown request' }, 400);
  } catch (e) {
    console.error(e);
    return reply({ error: 'Something went wrong.' }, 500);
  }
});
