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
    // Non-admin marketplace uses the final canvas even before controllers start.
    if(q.get('phone-pilot')!=='1')document.documentElement.dataset.siduoShopFrame='true';
    const store=q.get('store');
    if(store&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(store))storeId=store;
  }
  // Legacy entry points are navigation only. Valid one-time handoffs are
  // still consumed exclusively by the original authenticated controllers.
  const noHandoff=()=>{
    const q=new URLSearchParams(location.search);
    if(member){
      if(q.get('entry')==='login'){document.documentElement.dataset.siduoEntry='login';return;}
      const target=new URL('/portal/member/',location.origin);
      target.searchParams.set('entry','login');
      target.searchParams.set('v','uniform-app-frame-20270102-2254');
      if(q.get('return')==='ecosystem')target.searchParams.set('return','ecosystem');
      const route=location.hash?.startsWith('#siduo-view=')?location.hash.slice(12):q.get('siduo-view');
      if(route&&(/^(home|mall|messages|ecosystem|mine|shop-orders|shop-favorites)$/.test(route)||/^store:[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(route)))target.searchParams.set('siduo-view',route);
      location.replace(target.pathname+target.search);return;
    }
    if(storeId){location.replace('/#store='+storeId);return;}
    // Preserve the independently authorized private phone-pilot access route,
    // and never redirect the separate administrator area.
    if(q.get('phone-pilot')==='1')return;
    if(location.hash==='#siduo-shop=orders'){location.replace('/portal/member/?entry=login&siduo-view=shop-orders&v=uniform-app-frame-20270102-2254');return;}
    if(location.hash==='#siduo-shop=favorites'){location.replace('/portal/member/?entry=login&siduo-view=shop-favorites&v=uniform-app-frame-20270102-2254');return;}
    location.replace('/#mall');
  };
  const key = member ? 'siduo-formal:shop-member:v1' : 'siduo-formal:member-shop:v1';
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw || raw.length > 240) {noHandoff();return;}
    const value = JSON.parse(raw), now = Date.now();
    if (!Number.isFinite(value?.expiresAt) || value.expiresAt <= now || value.expiresAt > now + 35000 ||
        !/^0x[a-f0-9]{40}$/.test(value.wallet || '') || !/^[0-9a-f]{64}$/.test(value.code || '')) {noHandoff();return;}
    const root = document.documentElement;
    root.dataset.siduoArrival = member ? 'member' : 'shop';
    // This only chooses the visual destination. It neither consumes the grant
    // nor establishes identity. Unknown destinations never receive a selected tab.
    if(member){
      const q=new URLSearchParams(location.search);
      const target=location.hash?.startsWith('#siduo-view=')?location.hash.slice(12):q.get('siduo-view');
      if(!target||/^(home|messages|ecosystem|mine)$/.test(target))root.dataset.siduoArrivalView=target||'home';
    }
    const clear = () => { delete root.dataset.siduoArrival; };
    document.addEventListener('DOMContentLoaded', clear, { once: true });
    window.addEventListener('pageshow', clear, { once: true });
    setTimeout(clear, 12000);
  } catch (_) { noHandoff(); }
})();
