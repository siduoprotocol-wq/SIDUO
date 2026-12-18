(() => {
  "use strict";
  // EIP-6963 display metadata is unverified text, never a URL or markup.
  function create(select,onChange,onChoices) {
    const providers=new Map(), choices=new Map(), announced=new Set();
    let serial=0;
    function add(provider,name,preferred) {
      if (!provider || typeof provider.request!=="function" ||
          typeof provider.on!=="function" || typeof provider.removeListener!=="function") return;
      const previous=choices.get(provider);
      const label=typeof name==="string" ? name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,"").trim().slice(0,64) : "";
      if (previous) {
        if (preferred && label && !announced.has(provider)) previous.textContent=label+" · "+previous.value;
        if (preferred) announced.add(provider);
        return;
      }
      if (providers.size>=24) return;
      const id=String(++serial), option=document.createElement("option");
      option.value=id;
      option.textContent=(label||"浏览器钱包 / Browser wallet")+" · "+id;
      providers.set(id,provider);
      choices.set(provider,option);
      if (preferred) announced.add(provider);
      select.append(option);
      onChoices?.();
    }
    function announce(event) {
      try { if (event?.detail) add(event.detail.provider,event.detail.info?.name,true); } catch { /* ignore malformed metadata */ }
    }
    function discover() {
      window.dispatchEvent(new Event("eip6963:requestProvider"));
      try {
        add(window.trustwallet?.ethereum,"Trust Wallet",false);
        const fallback=window.ethereum;
        const legacy=Array.isArray(fallback?.providers)?fallback.providers.slice(0,24):[];
        for (const provider of legacy) add(provider,"浏览器钱包 / Browser wallet",false);
        if (!legacy.length) add(fallback,"浏览器默认钱包 / Default browser wallet",false);
      } catch { /* an incomplete legacy provider must not hide standard providers */ }
    }
    window.addEventListener("eip6963:announceProvider",announce);
    window.addEventListener("pageshow",discover);
    window.addEventListener("focus",discover);
    window.addEventListener("ethereum#initialized",discover);
    select.addEventListener("change",()=>onChange?.());
    discover();
    return Object.freeze({current:()=>providers.get(select.value),hasChoices:()=>providers.size>0,discover});
  }
  Object.defineProperty(window,"SIDUOWalletPicker",{value:Object.freeze({create})});
})();
