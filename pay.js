(() => {
  const msg = t => document.getElementById('payMsg').textContent = t;
  const buttons = [...document.querySelectorAll('[data-plan]')];
  // Play Store rules: no outside payment button inside the Android app.
  let inApp = false;
  try {
    if (document.referrer.startsWith('android-app://')) sessionStorage.setItem('inApp', '1');
    inApp = sessionStorage.getItem('inApp') === '1';
  } catch {}
  if (inApp) buttons.forEach(b => b.hidden = true);

  const call = async body => {
    const { data, error } = await db.functions.invoke('payment', { body });
    if (error) {
      const info = await error.context?.json?.().catch(() => null);
      throw new Error(info?.error || 'Payment service is not available.');
    }
    return data;
  };

  buttons.forEach(button => button.onclick = async () => {
    if (!db) return msg('Payments are not set up yet.');
    const user = await currentUser();
    if (!user) return msg('Please log in under Library first.');
    if (!window.Razorpay) return msg('Could not load the payment window. Check your internet.');
    button.disabled = true; msg('Opening payment…');
    try {
      const order = await call({ action: 'order', plan: button.dataset.plan });
      new Razorpay({
        key: order.key_id, order_id: order.order_id, amount: order.amount, currency: 'INR',
        name: 'VingSpark', description: 'Pro ' + button.dataset.plan, prefill: { email: user.email },
        handler: async r => {
          msg('Confirming payment…');
          try {
            await call({ action: 'verify', order_id: r.razorpay_order_id, payment_id: r.razorpay_payment_id, signature: r.razorpay_signature });
            await loadPlan(); msg('Payment successful. Pro is active.');
          } catch {
            msg('Payment received but not confirmed yet. Do not pay again. Reopen the app in a few minutes.');
          }
        }
      }).open();
      msg('');
    } catch (e) { msg(e.message); }
    button.disabled = false;
  });
})();
