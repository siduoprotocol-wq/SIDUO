(() => {
  "use strict";
  // EIP-6963 display metadata is unverified text, never a URL or markup.
  function create(select,onChange) {
    const providers=new Map(), choices=new Map(), announced=new Set();
    let serial=0,manual=false;
    const mobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(/Mac/i.test(navigator.platform??"")&&navigator.maxTouchPoints>1);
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
      chooseCurrent();
    }
    function announce(event) {
      try { if (event?.detail) add(event.detail.provider,event.detail.info?.name,true); } catch { /* ignore malformed metadata */ }
    }
    function chooseCurrent() {
      const fallback=window.ethereum;
      const direct=choices.get(fallback);
      const only=providers.size===1?[...providers.keys()][0]:"";
      const current=only||((!Array.isArray(fallback?.providers)||fallback.providers.length<=1)&&direct?direct.value:"");
      if(mobile&&!manual&&select.value!==current) select.value=current;
      const active=mobile&&current&&select.value===current?"true":"false";
      if(select.dataset.currentWallet!==active)select.dataset.currentWallet=active;
    }
    function discover() {
      window.dispatchEvent(new Event("eip6963:requestProvider"));
      try {
        const fallback=window.ethereum;
        const legacy=Array.isArray(fallback?.providers)?fallback.providers.slice(0,24):[];
        for (const provider of legacy) add(provider,"浏览器钱包 / Browser wallet",false);
        if (!legacy.length) add(fallback,"浏览器默认钱包 / Default browser wallet",false);
      } catch { /* an incomplete legacy provider must not hide standard providers */ }
      chooseCurrent();
    }
    window.addEventListener("eip6963:announceProvider",announce);
    window.addEventListener("pageshow",discover);
    window.addEventListener("ethereum#initialized",discover);
    window.addEventListener("focus",discover);
    select.addEventListener("change",()=>{manual=true;chooseCurrent();onChange?.();});
    discover();
    chooseCurrent();
    return Object.freeze({current:()=>providers.get(select.value),hasChoices:()=>providers.size>0});
  }
  Object.defineProperty(window,"SIDUOWalletPicker",{value:Object.freeze({create})});
})();

