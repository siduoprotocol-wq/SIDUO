(() => {
  "use strict";
  const origin = "https://siduoprotocol.com";
  if (location.origin !== origin) return;
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (/Mac/i.test(navigator.platform ?? "") && navigator.maxTouchPoints > 1);
  if (!mobile) return;
  const pageUrl=new URL("/portal/member/",origin);
  const current=new URL(location.href);
  if(current.searchParams.get("entry")==="login"){pageUrl.searchParams.set("entry","login");pageUrl.searchParams.set("v","app-entry-audit-20270102-2027");}
  if(current.searchParams.get("return")==="ecosystem")pageUrl.searchParams.set("return","ecosystem");
  const route=current.hash.startsWith("#siduo-view=")?current.hash.slice("#siduo-view=".length):current.searchParams.get("siduo-view");
  if(route&&(/^(home|mall|messages|ecosystem|mine|shop-orders|shop-favorites)$/.test(route)||/^store:[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(route)))pageUrl.searchParams.set("siduo-view",route);
  const page=pageUrl.href;
  const help=document.getElementById("walletBrowserHelp");if(help)help.href=page;
  const options = document.getElementById("mobileWalletEntry");
  const injected = document.getElementById("injectedWalletEntry");
  if (!options || !injected) return;
  const links = {
    mobileMetaMask: "https://link.metamask.io/dapp/" + page.slice("https://".length),
    mobileTrust: "https://link.trustwallet.com/open_url?coin_id=714&url=" + encodeURIComponent(page),
    mobileTokenPocket: "tpdapp://open?params=" + encodeURIComponent(JSON.stringify({url:page,source:"SIDUO"})),
    mobileBitget: "https://bkcode.vip?action=dapp&url=" + encodeURIComponent(page),
  };
  for (const [id, href] of Object.entries(links)) document.getElementById(id).href = href;
  const sync = () => {
    const ready = typeof window.ethereum?.request === "function" && typeof window.ethereum?.on === "function";
    options.hidden = ready;
    injected.hidden = !ready;
    return ready;
  };
  sync();
  for (const event of ["focus", "pageshow", "ethereum#initialized"]) window.addEventListener(event, sync);
  document.addEventListener("visibilitychange", sync);
  let tries=0;
  const wait = window.setInterval(() => { if (sync() || ++tries >= 24) window.clearInterval(wait); }, 250);
})();
