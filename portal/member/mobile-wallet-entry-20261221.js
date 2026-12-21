(() => {
  "use strict";
  const origin = "https://siduoprotocol.com";
  if (location.origin !== origin) return;
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (/Mac/i.test(navigator.platform ?? "") && navigator.maxTouchPoints > 1);
  if (!mobile) return;
  const page = origin + "/portal/member/";
  const options = document.getElementById("mobileWalletEntry");
  const injected = document.getElementById("injectedWalletEntry");
  if (!options || !injected) return;
  const links = {
    mobileMetaMask: "https://link.metamask.io/dapp/siduoprotocol.com/portal/member/",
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
