(() => {
  'use strict';
  // Presentation/navigation only. The existing controller alone consumes and
  // validates the one-time authorization and opens the authenticated session.
  if (location.origin !== 'https://siduoprotocol.com') return;
  const path = location.pathname;
  const member = /^\/portal\/member\/(?:index\.html)?$/.test(path);
  const shop = /^\/portal\/shop\/(?:index\.html)?$/.test(path);
  if (!member && !shop) return;
  let storeId=null;
  if (shop) {
    const q = new URLSearchParams(location.search);
    if (q.get('platform-admin') === '1') return;
    const store=q.get('store');
    if(store&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(store))storeId=store;
  }
  const guestStore=()=>{if(storeId)location.replace('/#store='+storeId)};
  const key = member ? 'siduo-formal:shop-member:v1' : 'siduo-formal:member-shop:v1';
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw || raw.length > 240) {guestStore();return;}
    const value = JSON.parse(raw), now = Date.now();
    if (!Number.isFinite(value?.expiresAt) || value.expiresAt <= now || value.expiresAt > now + 35000 ||
        !/^0x[a-f0-9]{40}$/.test(value.wallet || '') || !/^[0-9a-f]{64}$/.test(value.code || '')) {guestStore();return;}
    const root = document.documentElement;
    root.dataset.siduoArrival = member ? 'member' : 'shop';
    const clear = () => { delete root.dataset.siduoArrival; };
    document.addEventListener('DOMContentLoaded', clear, { once: true });
    window.addEventListener('pageshow', clear, { once: true });
    setTimeout(clear, 12000);
  } catch (_) { guestStore(); }
})();
