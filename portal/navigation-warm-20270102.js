(() => {
 "use strict";
 if(location.origin!=="https://siduoprotocol.com")return;
 const path=location.pathname,query=new URLSearchParams(location.search);
 if(query.get("platform-admin")==="1"||query.get("phone-pilot")==="1")return;
 const member=path==="/portal/member/"||path==="/portal/member/index.html",shop=path==="/portal/shop/"||path==="/portal/shop/index.html";
 if(!member&&!shop)return;
 const network=navigator.connection;
 if(network?.saveData||["slow-2g","2g"].includes(network?.effectiveType))return;
 const targets=member?[
  "/portal/shop/?v=app-entry-audit-20270102-2027",
  "/wallet-picker-fast-member-20270102.js?v=entry-speed-20270102-2146",
  "/portal/shop/shop-store-sku-aftersale-20261230.js?v=store-direct-read-20270102-2200",
  "/portal/shop/merchant-sku-20261230.mjs?v=sku-plain-language-20270101"
 ]:[
  "/portal/member/?entry=login&v=stable-first-paint-20270102-2252&siduo-view=home",
  "/portal/member/?entry=login&v=stable-first-paint-20270102-2252&siduo-view=mine",
  "/portal/member/member-experience-20270102.css?v=stable-first-paint-20270102-2252",
  "/portal/member/member-experience-20270102.js?v=member-mine-transition-20270102",
  "/portal/member/member-trade-rewards-20261222.js?v=balance-layout-20270102-2047"
 ];
 const ready=()=>document.visibilityState!=="hidden"&&(member?document.getElementById("memberView")?.hidden===false&&document.getElementById("memberShop")?.hidden===false:document.querySelector("main")?.classList.contains("shop-experience-store-signed")||document.getElementById("member-orders")?.hidden===false&&document.getElementById("logout")?.hidden===false);
 let done=false,scheduled=false,observer;
 function warm(){scheduled=false;if(done||!ready())return;done=true;observer?.disconnect();document.removeEventListener("visibilitychange",check);
  const probe=document.createElement("link");if(probe.relList?.supports&&!probe.relList.supports("prefetch"))return;
  for(const url of targets){const link=document.createElement("link");link.rel="prefetch";link.href=url;document.head.append(link);}
 }
 function check(){if(done||scheduled||!ready())return;scheduled=true;if("requestIdleCallback" in window)window.requestIdleCallback(warm,{timeout:1500});else setTimeout(warm,800);}
 observer=new MutationObserver(check);
 for(const e of member?[document.getElementById("memberView"),document.getElementById("memberShop")]:[document.querySelector("main"),document.getElementById("member-orders"),document.getElementById("logout")])if(e)observer.observe(e,{attributes:true,attributeFilter:["hidden","class"]});
 document.addEventListener("visibilitychange",check);check();
})();
