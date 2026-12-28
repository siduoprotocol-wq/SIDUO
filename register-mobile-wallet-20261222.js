(() => {
 "use strict";
 const site="https://siduoprotocol.com",api="https://iboscmmfdiqrmahbeeqg.supabase.co/functions/v1/wallet-invite-handoff";
 if(location.origin!==site)return;
 const mobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(/Mac/i.test(navigator.platform??"")&&navigator.maxTouchPoints>1);
 const el=x=>document.getElementById(x),panel=el("reg-wallet-apps"),field=el("inviteCode"),picker=el("walletPicker"),connect=el("connectBtn"),form=el("reg-wallet-form"),note=el("reg-wallet-note"),retry=el("reg-wallet-retry");
 if(!panel||!field||!note||!connect||!retry)return;
 const codeFmt=/^[a-f0-9]{64}$/,tokenFmt=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
 const page=new URL(location.href);let token=page.searchParams.get("handoff");

 const linked=!!token||/^#invite=[a-f0-9]{64}$/.test(page.hash);field.readOnly=true;let issued=null,issuedAt=0,busy=false,attempted=false,refreshTimer;
 const say=(zh,en)=>{note.dataset.zh=zh;note.dataset.en=en;note.textContent=document.documentElement.lang.startsWith("zh")?zh:en;};
 const ready=()=>typeof window.ethereum?.request==="function"||(picker?.options.length??0)>1;
 // One entry per wallet. Official HTTPS links handle installation when supported;
 // Android Chrome intents and a bounded visible-page fallback cover custom URI routes.
 const downloads=Object.freeze({TokenPocket:"https://download.tokenpocket.pro/","Bitget Wallet":"https://web3.bitget.com/wallet-download"});
 function walletJumpLinks(target,ua,platform,touchPoints){
  const android=/Android/i.test(ua),androidIntent=android&&/Chrome\//i.test(ua),ios=/iPhone|iPad|iPod/i.test(ua)||(/Mac/i.test(platform??"")&&touchPoints>1);
  const tp="tpdapp://open?params="+encodeURIComponent(JSON.stringify({url:target}));
  const bg="https://bkcode.vip?action=dapp&url="+encodeURIComponent(target);
  const intent=(deep,scheme,pkg,download)=>"intent://"+deep.slice(deep.indexOf("://")+3)+"#Intent;scheme="+scheme+";package="+pkg+";S.browser_fallback_url="+encodeURIComponent(download)+";end";
  return {MetaMask:{href:"https://link.metamask.io/dapp/"+target.slice(8)},"Trust Wallet":{href:"https://link.trustwallet.com/open_url?coin_id=20000714&url="+encodeURIComponent(target)},
   TokenPocket:androidIntent?{href:intent(tp,"tpdapp","vip.mytokenpocket",downloads.TokenPocket)}:{href:tp,fallback:downloads.TokenPocket},
   "Bitget Wallet":androidIntent?{href:intent(bg,"https","com.bitkeep.wallet",downloads["Bitget Wallet"])}:ios?{href:"bitkeep://bkconnect?action=dapp&url="+encodeURIComponent(target),fallback:downloads["Bitget Wallet"]}:{href:bg}
  };
 }
 const links=()=>walletJumpLinks(site+"/register.html"+(issued?"?handoff="+encodeURIComponent(issued):""),navigator.userAgent,navigator.platform,navigator.maxTouchPoints);
 let launchTimer=null;
 function cancelLaunch(){if(launchTimer!==null){clearTimeout(launchTimer);launchTimer=null}}
 function maybeFallback(download){
  cancelLaunch();if(!download)return;
  const began=Date.now();launchTimer=setTimeout(()=>{
   launchTimer=null;
   if(document.visibilityState==="visible"&&!ready()&&Date.now()-began<=10000)location.assign(download);
  },2500);
 }
 function clearLinks(){for(const a of panel.querySelectorAll("[data-open-wallet]")){a.removeAttribute("href");a.removeAttribute("data-fallback");a.setAttribute("aria-disabled","true");}}
 function applyLinks(){const table=links();for(const a of panel.querySelectorAll("[data-open-wallet]")){const dest=table[a.dataset.openWallet];if(!dest)continue;a.href=dest.href;if(dest.fallback)a.dataset.fallback=dest.fallback;else a.removeAttribute("data-fallback");a.removeAttribute("aria-disabled");}}
 async function request(op,value){
  const r=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json",apikey:"sb_publishable_7cgdLQ94jjtyKlFRC-FV7A_Kne79Z7e"},cache:"no-store",referrerPolicy:"strict-origin",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(8000),body:JSON.stringify({op,value})});
  if(!r.ok)throw Error("unavailable");return await r.json();
 }
 async function issue(){
  if(busy||!mobile||ready()||!codeFmt.test(field.value))return;
  busy=true;issued=null;clearLinks();retry.hidden=true;
  say("正在准备钱包跳转…","Preparing wallet handoff…");
  try{const code=field.value;const res=await request("issue",code);if(!tokenFmt.test(res.handoff)||field.value!==code||ready())throw Error();issued=res.handoff;issuedAt=Date.now();applyLinks();say("邀请码已带入，请选择钱包。","Invitation received. Choose your wallet.");
   clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>{if(!ready()&&document.visibilityState!=="hidden")void issue();},120000);}
  catch{retry.hidden=false;say("无法准备邀请跳转。请重新打开会员分享的原邀请链接或重试。","Unable to prepare wallet handoff. Reopen the original invitation link or retry.");}finally{busy=false;}
 }
 async function take(){
  if(busy||attempted||!ready()||!tokenFmt.test(token??""))return;
  attempted=true;busy=true;
  say("正在自动填入邀请码…","Filling your invitation code…");
  try{const res=await request("take",token);if(!codeFmt.test(res.code))throw Error();
   if(field.value&&field.value!==res.code)throw Error();
   field.value=res.code;field.dispatchEvent(new Event("input",{bubbles:true}));say("邀请码已自动填入。请连接钱包并签名提交注册。","Your invitation has been filled in. Connect and sign to apply.");
  }catch{retry.hidden=false;say("暂时无法读取邀请码。请重试，若已过期，请重新打开原邀请链接。","Unable to read the invitation. Retry, or reopen the original link if expired.");}finally{busy=false;}}
 function sync(){
  const inside=ready();
  panel.hidden=!mobile||inside;
  if(form)form.hidden=mobile&&!inside;
  connect.hidden=mobile&&!inside;
  const auto=picker?.dataset.currentWallet==="true";
  picker?.closest(".wallet-choice")?.classList.toggle("reg-injected-hidden",mobile&&(!inside||auto));
  if(!linked){clearLinks();say("请打开邀请人分享的原邀请链接，邀请码会自动填入。","Open the original invitation link; the code will fill automatically.");return;}
  if(inside&&token&&!field.value)void take();
  else if(!inside&&mobile&&(!issued||Date.now()-issuedAt>=120000)&&!busy&&codeFmt.test(field.value))void issue();
  else if(!token&&!field.value&&!busy)say("请使用会员分享的邀请链接。邀请码自动带入，无需填写。","Open the original member invitation link. No manual code entry is needed.");

 }
 retry.onclick=()=>{retry.hidden=true;if(ready()&&token){attempted=false;void take();}else void issue();};
 for(const a of panel.querySelectorAll("[data-open-wallet]"))a.addEventListener("click",e=>{
   if(!linked){e.preventDefault();return;}
   if(!issued||Date.now()-issuedAt>=145000){e.preventDefault();void issue();return;}
   cancelLaunch();if(a.dataset.fallback)maybeFallback(a.dataset.fallback);
 });

 clearLinks();if(picker)new MutationObserver(sync).observe(picker,{childList:true,attributes:true,attributeFilter:["data-current-wallet"]});
 for(const e of ["ethereum#initialized","focus","pageshow"])window.addEventListener(e,sync);
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")cancelLaunch();sync();});
 window.addEventListener("pagehide",cancelLaunch);
 sync();
})();
