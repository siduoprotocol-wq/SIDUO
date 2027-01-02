(() => {
 "use strict";
 const config = Object.freeze({"endpoint":"https://iboscmmfdiqrmahbeeqg.supabase.co","publishableKey":"sb_publishable_7cgdLQ94jjtyKlFRC-FV7A_Kne79Z7e"});
 if (!config || location.origin!=="https://siduoprotocol.com" ||
     config.endpoint!=="https://iboscmmfdiqrmahbeeqg.supabase.co" ||
     !/^sb_publishable_[A-Za-z0-9_-]{20,120}$/.test(config.publishableKey)) return;
 const handoffKeys={forward:"siduo-formal:member-shop:v1",back:"siduo-formal:shop-member:v1"};
 const handoffWallet=/^0x[a-f0-9]{40}$/, handoffCode=/^[0-9a-f]{64}$/;
 function stashHandoff(key,value,wallet){
   if(value?.wallet!==wallet || !handoffWallet.test(wallet) || !handoffCode.test(value.code??"") ||
      !Number.isFinite(value.expiresAt)||value.expiresAt<=Date.now()||value.expiresAt>Date.now()+35000)throw Error("HANDOFF");
   sessionStorage.setItem(key,JSON.stringify({code:value.code,wallet,expiresAt:value.expiresAt}));
 }
 function consumeHandoff(key){
   try{const raw=sessionStorage.getItem(key);sessionStorage.removeItem(key);
     if(!raw||raw.length>240)return null;
     const d=JSON.parse(raw);
     return handoffWallet.test(d.wallet??"")&&handoffCode.test(d.code??"")&&Number.isFinite(d.expiresAt)&&d.expiresAt>Date.now()&&d.expiresAt<=Date.now()+35000?d:null;
   }catch{return null;}
 }
 async function exchangeHandoff(payload){
   const res=await fetch(config.endpoint+"/functions/v1/wallet-shop-handoff",{
     method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json"},
     body:JSON.stringify(payload),signal:AbortSignal.timeout(9000),cache:"no-store",redirect:"error"
   });
   if(!res.ok)throw Error("HANDOFF");
   return res.json();
 }
 const el=id=>document.getElementById(id), note=s=>el("status").textContent=s;
 const pageQuery=new URLSearchParams(location.search), adminMode=pageQuery.get("platform-admin")==="1";
 const storeParam=pageQuery.get("store"); let storeRoute=!adminMode&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(storeParam??"")?storeParam:null;
 el("admin").hidden=!adminMode;
 el("member").hidden=adminMode;
 el("own-shop").hidden=adminMode||Boolean(storeRoute);
 if(storeRoute){document.title="SIDUO 独立店铺";el("workspace-title").textContent="独立店铺";el("workspace-label").textContent="SIDUO / 独立商家";el("workspace-hint").textContent="连接会员钱包查看店铺及已审核商品。";}
 let ownListingIds=new Set();
 let memberView=(!adminMode&&!storeRoute&&location.hash==="#siduo-shop=orders")?"orders":(!adminMode&&!storeRoute&&location.hash==="#siduo-shop=favorites")?"favorites":"catalog", listingsReady=false, storeReady=false, ownStore=false, merchantRows=null, adminView=adminMode&&pageQuery.get("module")==="formal"?"formal":"review";
 const merchantTabs=el("merchant-tabs"), merchantProductSummary=el("merchant-products-summary");
 const merchantViews=["store","store-products","store-orders"];
 for(const b of merchantTabs.querySelectorAll("[data-merchant-view]"))b.onclick=()=>{if(shopSession?.role==="member"&&ownStore&&dashboardKey)void withButton(b,()=>chooseView(b.dataset.merchantView));};
 const adminViews=[["review","商品审核","listing-panel"],["store","店铺设置","store-settings"],["gate","上架门槛","listing-gate-panel"],["inventory","测试库存","market-items"],["orders","历史测试订单","market-orders"],["formal","正式订单与结算","formal-orders"],["config","正式商城设置","formal-config"]];
 const adminTabs=el("mall-admin-tabs"), adminLinks=new Map();
 if(adminMode){
  document.title="SIDUO 统一管理后台 · 商城";
  el("workspace-title").textContent="统一管理后台 · 商城";
  el("workspace-label").textContent="SIDUO / 管理后台";
  el("workspace-hint").textContent="仅授权管理员可进入。";
  el("member-center-return").textContent="← 返回统一管理后台";
  el("member-center-return").href="../admin/";
  for(const [key,label,target] of adminViews){
   const b=node("button",label);b.type="button";b.setAttribute("aria-controls",target);
   b.onclick=()=>{if(shopSession?.role!=="admin"||!dashboardKey)return;adminView=key;showCurrentView();if(key==="formal")void refreshFormalOrders();if(key==="config")void refreshFormalConfig();};
   adminLinks.set(key,b);adminTabs.append(b);
  }
 }
 let favoriteUI=null,favoriteInit=false,favoriteEnabled=false,favoriteOwner=null,favoriteEpoch=0;
 // Read optional merchant settings only when their actual page is presented.
 // No session/status caching, no write action, and each existing callback retains
 // its original wallet/session checks.
 const visibleReads=new Map();
 let visibleDrainQueued=false;
 function queueVisibleRead(host,key,run){
  let tasks=visibleReads.get(host);if(!tasks){tasks=new Map();visibleReads.set(host,tasks);}
  tasks.set(key,run);scheduleVisibleReads();
 }
 function scheduleVisibleReads(){
  if(visibleDrainQueued)return;visibleDrainQueued=true;Promise.resolve().then(()=>{
   visibleDrainQueued=false;
   for(const [host,tasks] of visibleReads){
    if(!host.isConnected){visibleReads.delete(host);continue}
    if(host.closest("[hidden]"))continue;
    visibleReads.delete(host);
    for(const run of tasks.values())try{Promise.resolve(run()).catch(()=>{});}catch{}
   }
  });
 }
 function showCurrentView(){
  const member=shopSession?.role==="member"&&Boolean(dashboardKey)&&!storeRoute;
  const platform=shopSession?.role==="admin"&&Boolean(dashboardKey)&&adminMode;
  el("listing-catalog-panel").hidden=!member||memberView!=="catalog"||!listingsReady;
  adminTabs.hidden=!platform;el("unified-admin-areas").hidden=!platform||!shopScope;
  for(const [key,b] of adminLinks){b.hidden=platform&&!!shopScope&&!shopScope.assets&&["config","gate","store"].includes(key);b.setAttribute("aria-pressed",String(key===adminView));}
  if(platform&&shopScope&&!shopScope.assets&&["config","gate","store"].includes(adminView))adminView="review";
  for(const b of el("unified-admin-areas").querySelectorAll("[data-section]")){
    const scope={members:"members",payout:"assets",announcements:"system"}[b.dataset.section];
    b.hidden=!platform||!shopScope||shopScope[scope]!==true;
   }
  el("store-settings").hidden=!((platform&&adminView==="store")||(member&&memberView==="store"))||!storeReady;
  el("listing-panel").hidden=!((platform&&adminView==="review")||(member&&(memberView==="store-products"||memberView==="store"&&!ownStore)))||!listingsReady;
   merchantTabs.hidden=!(member&&ownStore&&merchantViews.includes(memberView));
   merchantProductSummary.hidden=!(member&&ownStore&&memberView==="store");
   for(const b of merchantTabs.querySelectorAll("[data-merchant-view]"))b.setAttribute("aria-pressed",String(b.dataset.merchantView===memberView));
  el("listing-gate-panel").hidden=!(platform&&adminView==="gate")||!listingsReady;
  el("market-items").hidden=!(platform&&adminView==="inventory");
  el("market-orders").hidden=!(platform&&adminView==="orders");
  el("formal-orders").hidden=!(member&&(memberView==="orders"||ownStore&&["store","store-orders"].includes(memberView))||platform&&adminView==="formal");
  el("formal-config").hidden=!(platform&&adminView==="config");
  el("member-orders").hidden=!member;
  const favButton=el("member-favorites"),favPanel=el("favorite-panel");if(favButton){favButton.hidden=!member||!favoriteEnabled;favButton.setAttribute("aria-pressed",String(memberView==="favorites"));}if(favPanel)favPanel.hidden=!(member&&memberView==="favorites"&&favoriteEnabled);
  el("member").setAttribute("aria-pressed",String(memberView==="catalog"));
  el("member-orders").setAttribute("aria-pressed",String(memberView==="orders"));
  el("own-shop").setAttribute("aria-pressed",String(merchantViews.includes(memberView)));
  el("formal-order-heading").textContent=platform?"正式商城订单":memberView==="store"?"经营订单概览":memberView==="store-orders"?"我的销售订单":"我的订单";
  scheduleVisibleReads();
 }
 const states={placed:"已提交",preparing:"处理中",fulfilled:"已完成",cancelled:"已取消"};
 let formalSerial=0,configSerial=0;
 let version=0,provider,shopSession,sessionTimer,continuation,handoffBusy=false,dashboardKey,writeRev=0,readSerial=0,lastRead=0,shopScope;
 const jobs=new Map(), maxWrites=4;
 const itemCards=new Map(), orderCards=new Map();
 const pending=new Map(), drafts=new Map();
 const listingRows=new Map(), listingCatalog=new Map();
 const listingStates={pending:"待审核",approved:"已上架",rejected:"未通过",withdrawn:"已下架"};
 let listingDraftId,skuCatalogEpoch=0;
 const PHONE_PILOT_UI_CLOSED=false; // private single pilot; server pins buyer and order
 let privatePilotPanel=null,privatePilotSession=null;
 function clearPrivatePilot(){privatePilotPanel?.remove();privatePilotPanel=null;privatePilotSession=null;}
 async function mountPrivatePilot(){
  if(PHONE_PILOT_UI_CLOSED||pageQuery.get("phone-pilot")!=="1"||adminMode||storeRoute||shopSession?.role!=="member")return;
  const active=shopSession,selected=wallets?.current();if(!selected||!active)return;
  if(privatePilotPanel?.isConnected&&privatePilotSession===active)return;
  clearPrivatePilot();const root=node("div");root.className="phone-pilot-private-panel";el("listing-catalog-panel").prepend(root);privatePilotPanel=root;privatePilotSession=active;
  const getSession=()=>shopSession===active&&wallets.current()===selected&&root.isConnected?active:null;
  const alive=()=>!!getSession()&&active.expiresAt>Date.now();
  const checkWallet=async()=>{const [chain,accounts]=await Promise.all([selected.request({method:"eth_chainId"}),selected.request({method:"eth_accounts"})]);if(!alive()||chain!=="0x38"||String(accounts?.[0]??"").toLowerCase()!==active.address)throw Error("SESSION_REQUIRED");};
  try{const [p,phone,sku,shop]=await Promise.all([import("./phone-pilot-ui.mjs?v=phone-pilot-closed-20261231"),import("./phone-recipient-ui-20261231.mjs?v=phone-checkout-clarity-20270102"),import("./merchant-sku-20261230.mjs?v=sku-plain-language-20270101"),import("./shop-merchant-aftersale-20261230.mjs?v=payment-readiness-20270102-2136")]);
   if(!alive())return;const openOrders=async()=>{if(!alive())return;memberView="orders";showCurrentView();await refreshFormalOrders(true);};
   await p.mountPhonePilot({host:root,api:phone.makePhoneRecipientApi({getSession,provider:selected,publishableKey:config.publishableKey,privatePilotSetup:true}),skuApi:sku.makeSkuApi({getSession,checkWallet,publishableKey:config.publishableKey}),alive,mountOffer:({host,item,onCreated})=>shop.mountGeneralOffer({host,item,getSession,provider:selected,publishableKey:config.publishableKey,onCreated}),onOrder:openOrders,onCreated:async()=>{if(alive())await act("member_dashboard",[],data=>renderDashboard(data,false));}});
  }catch{if(alive())root.replaceChildren();}
 }
 function clearListings(){clearPrivatePilot();skuCatalogEpoch++;clearCatalogPhotoQueue();ownListingIds.clear();merchantRows=null;merchantProductSummary.replaceChildren();listingsReady=false;listingDraftId=undefined;listingRows.clear();listingCatalog.clear();el("listing-panel").hidden=true;for(const id of ["listing-form","listing-rows","listing-catalog","listing-gate-editor"]){const host=el(id);host.replaceChildren();host.emptyRow=null;host.gateRevision=undefined;host.skuKey=undefined;}}
 function clearPanels(){visibleReads.clear();clearFavorites();clearFormalConfig();formalClear();clearStore();clearListings();dashboardKey=undefined;itemCards.clear();orderCards.clear();el("draft-box").replaceChildren();el("items").replaceChildren();el("orders").replaceChildren();el("orders").emptyRow=null;showCurrentView();}
 function leave(){clearTimeout(sessionTimer);sessionTimer=undefined;shopSession=undefined;shopScope=undefined;continuation=undefined;handoffBusy=false;}
 function reset(message="钱包或网络已切换，请重新签名查看。"){version++;jobs.clear();writeRev=0;readSerial=0;lastRead=0;leave();drafts.clear();memberView="catalog";adminView="review";clearPanels();note(typeof message==="string"?message:"钱包或网络已切换，请重新签名查看。");busyUI(false);}
 function bind(next){
  if(provider===next)return;
  for(const event of ["accountsChanged","chainChanged","disconnect"])provider?.removeListener?.(event,reset);
  provider=next;
  for(const event of ["accountsChanged","chainChanged","disconnect"])provider?.on?.(event,reset);
 }
 const wallets=window.SIDUOWalletPicker?.create(el("walletPicker"),()=>{bind(undefined);reset();});
 function node(tag,s){const e=document.createElement(tag);if(s!==undefined)e.textContent=s;return e;}
 async function withButton(control,action){
  if(control.disabled)return;
  control.disabled=true;
  control.setAttribute("aria-busy","true");
  try{return await action();}
  finally{control.removeAttribute("aria-busy");control.disabled=!!control.shopBlocked||jobs.has(control.shopKey);}
 }
 function button(text,action,disabled=false,key){
  const e=node("button",text);e.type="button";e.shopBlocked=disabled;e.shopKey=key;
  if(key)e.setAttribute("data-operation-key",key);
  e.disabled=disabled||jobs.has(key);e.onclick=()=>withButton(e,action);return e;
 }
 function syncButtons(key){
  for(const control of document.querySelectorAll("[data-operation-key]")){
   if(control.shopKey!==key)continue;
   const disabled=!!control.shopBlocked||jobs.has(key)||control.getAttribute("aria-busy")==="true";
   if(control.disabled!==disabled)control.disabled=disabled;
  }
 }
 function readTicket(){return {n:++readSerial,w:writeRev};}
 function showSnapshot(ticket,data,render){
  if(ticket.w!==writeRev||ticket.n<lastRead)return false;
  render(data);lastRead=ticket.n;return true;
 }
 function canSwitch(){
  if(!jobs.size)return true;
  note("请等当前操作完成，再切换会员或管理员。");return false;
 }
 function busyUI(state){
  if(!state)for(const id of ["member","member-orders","own-shop","admin","walletPicker","logout"]){const control=el(id);if(control.getAttribute("aria-busy")!=="true")control.disabled=false;}
  const adminLabel=shopSession?.role==="admin"?"刷新平台管理":"签名登录平台管理";
  const memberLabel=shopSession?.role==="member"?(storeRoute?"进入会员店铺":"在售商品"):"会员登录";
  if(el("admin").textContent!==adminLabel)el("admin").textContent=adminLabel;
  if(el("member").textContent!==memberLabel)el("member").textContent=memberLabel;
  el("logout").hidden=!shopSession;
 }
 const adminOps=new Set(["admin_dashboard","product","adjust","advance","listing_review","listing_gate_set","store_policy_set","listing_admin_photos"]),memberOps=new Set(["member_dashboard","place","listing_save","listing_withdraw","store_open","store_view","listing_member_photos"]);
 async function act(op,args,render,requestKey,report){
   if(handoffBusy)return;
  const say=message=>{note(message);report?.(message);};
  const selected=wallets?.current();
  if(!selected){say("请先选择已安装的钱包。");return;}
  const role=adminOps.has(op)||op==="admin_sign_in"?"admin":"member";
  const usingSession=adminOps.has(op)||memberOps.has(op);
  if(usingSession&&(!shopSession||shopSession.role!==role||Date.now()>=shopSession.expiresAt)){reset("商城登录已过期，请重新签名登录。");return;}
  const currentSession=usingSession?shopSession:null;
  const start=version;
  let pendingId;
  const isRead=["member_sign_in","member_dashboard","admin_sign_in","admin_dashboard","store_view","listing_admin_photos","listing_member_photos"].includes(op);
  const key=!usingSession?"sign-in":isRead?"read:"+role:op==="advance"?"order:"+args[0]:op.startsWith("listing_")?"listing:"+args[0]:"sku:"+args[0];
  if(jobs.has(key)||jobs.has("sign-in")){say("这项操作正在处理，请勿重复提交。");return;}
  if(!usingSession&&!canSwitch())return;
  if(!isRead&&[...jobs.values()].filter(x=>x.write).length>=maxWrites){say("已有 4 项操作正在处理，请稍后再提交。");return;}
  const job={write:!isRead};jobs.set(key,job);syncButtons(key);busyUI(true);
  let sent=false;
  if(!usingSession)clearPanels();
  function current(){return start===version&&wallets.current()===selected&&(!usingSession||shopSession===currentSession);}
  try{
   bind(selected);
   const accounts=await selected.request({method:usingSession?"eth_accounts":"eth_requestAccounts"});
   const address=accounts?.[0]?.toLowerCase();
   if(!/^0x[a-f0-9]{40}$/.test(address??"")||(usingSession&&currentSession.address!==address))throw Error("WALLET");
   async function verify(){
    if(!current())throw Error("WALLET");
    const [addresses,chain]=await Promise.all([selected.request({method:"eth_accounts"}),selected.request({method:"eth_chainId"})]);
    if(!current()||addresses?.[0]?.toLowerCase()!==address||chain!=="0x38")throw Error("WALLET");
   }
   await verify();
   if(requestKey!==undefined){
    pendingId=address+"|"+op+"|"+requestKey;
    if(!pending.has(pendingId))pending.set(pendingId,crypto.randomUUID());
    args=[...args,pending.get(pendingId)];
   }
   async function send(payload,token){
    const headers={"Content-Type":"application/json",apikey:config.publishableKey};
    if(token)headers["x-siduo-shop-session"]=token;
    if(payload.operation==="listing_save"&&(payload.args?.length===5||(payload.args?.length===6&&payload.args[4]!==null)))headers["x-siduo-listing-media"]="1";
    const response=await fetch(config.endpoint+"/functions/v1/wallet-shop",{method:"POST",cache:"no-store",credentials:"omit",redirect:"error",
      signal:AbortSignal.timeout(20000),headers,body:JSON.stringify(payload)});
    const body=await response.json();
    if(!response.ok){
     const error=Error(body.error||"SHOP_UNAVAILABLE");error.status=response.status;throw error;
    }
    return body;
   }
   let body;const ticket=isRead?readTicket():null;
   if(usingSession){
    sent=true;
    body=await send({operation:op,args},currentSession.token);
   }else{
    const nonce=crypto.randomUUID().replaceAll("-",""), issued=new Date().toISOString();
    const scope=op==="admin_sign_in"?["Starts an admin session for test products, inventory and test orders. Active use renews it; it expires after 30 minutes idle or 24 hours total."]:
       op==="member_sign_in"?["Starts a member session for products and your own test orders. Active use renews it; it expires after 30 minutes idle or 24 hours total."]:[];
    const message=["SIDUO Member Shop","Site: "+location.origin,"Service: "+new URL(config.endpoint).origin,
     "Chain ID: 56","Wallet: "+address,"Action: "+op,"Parameters: "+JSON.stringify(args),"Nonce: "+nonce,
     "Issued At: "+issued,"Valid for 120 seconds. No token transfers, approvals or payment.",...scope].join("\n");
    const hex=Array.from(new TextEncoder().encode(message),v=>v.toString(16).padStart(2,"0")).join("");
    say("请在钱包签名登录。保持连接并继续操作时，登录会自动续期。");
    const signature=await selected.request({method:"personal_sign",params:["0x"+hex,address]});
    await verify();
    if(Date.now()-Date.parse(issued)>=120000)throw Error("SHOP_SIGNATURE_INVALID");
    sent=true;
    body=await send({wallet:address,operation:op,args,nonce,issued,signature});
   }
   if(pendingId)pending.delete(pendingId);
   await verify();
   if(!isRead)writeRev++;
   function renew(session,initial=false){
    const expiresAt=session?.expiresAt,token=session?.token,now=Date.now();
    if(typeof token!=="string"||token.length<100||token.length>180||!Number.isSafeInteger(expiresAt)||expiresAt<=now||expiresAt>now+1860000){
     if(initial)throw Error("SHOP_SESSION_UNAVAILABLE");
     return;
    }
    if(initial)shopSession={token,expiresAt,address,role};
    else if(shopSession===currentSession&&expiresAt>=currentSession.expiresAt)Object.assign(shopSession,{token,expiresAt});
    else return;
    clearTimeout(sessionTimer);
    const keep=shopSession;
    sessionTimer=setTimeout(()=>{if(shopSession===keep)reset("商城登录已过期，请重新签名登录。");},expiresAt-now);
   }
   if(op==="admin_sign_in"||op==="member_sign_in")renew(body.session,true);
   else if(usingSession)renew(body.session);
   if(role==="admin"){await readShopPermissions(start,selected,address);await verify();}
   if(isRead)showSnapshot(ticket,body.data,render);
   else{
    try{
     const nextRead=readTicket();
     const fresh=await send({operation:role==="admin"?"admin_dashboard":"member_dashboard",args:[]},currentSession.token);
     await verify();
     renew(fresh.session);
     const input=document.getElementById("draft-title");
     if(op==="product"&&input&&args[2]===false&&drafts.get(args[1])===args[0]&&"测试商品 · "+input.value.trim()===args[1])input.value="";
     if(op==="listing_save"&&args[1]===0&&listingDraftId===args[0]){
      const form=el("listing-form").querySelector("form");
      if(form?.listingValues?.[0].value.trim()===args[2]&&form?.listingValues?.[1].value.trim()===args[3])form.reset();
      listingDraftId=undefined;
     }
     showSnapshot(nextRead,fresh.data,d=>renderDashboard(d,role==="admin"));
     say(op==="listing_save"?"商品已提交，等待管理员审核。":op==="place"?"测试订单已提交，不付款、不发货。":"操作已保存，后台已更新。");
    }catch(error){
     if(start!==version)return;
     if(["SHOP_ADMIN_SESSION_EXPIRED","ADMIN_REQUIRED","MEMBER_REQUIRED"].includes(error.message))reset("操作已保存；如需继续，请重新签名登录。");
     else say("操作已保存，但列表未刷新。点刷新按钮即可，不用重新签名。");
    }
   }
  }catch(error){
   if(pendingId&&(!sent||(sent&&error.status>=400&&error.status<500)))pending.delete(pendingId);
   if(start!==version)return;
   if(usingSession&&["SHOP_ADMIN_SESSION_EXPIRED","ADMIN_REQUIRED","MEMBER_REQUIRED","WALLET"].includes(error.message)){
    reset(error.message==="ADMIN_REQUIRED"?"当前钱包没有商城管理员权限。":error.message==="MEMBER_REQUIRED"?"此钱包尚未通过会员审核。":"商城已退出，请选对钱包和网络后重新签名。");
   }else if(error.code===4001)say("已取消签名。");
   else if(error.message==="WALLET")say("请核对钱包，并切换到 BNB Smart Chain。");
   else say(({
     MEMBER_REQUIRED:"此钱包尚未通过会员审核。",ADMIN_REQUIRED:"此钱包没有商城管理员权限。",
     ITEM_UNAVAILABLE:"测试库存不足，订单未提交。",INVALID_PRODUCT:"商品信息无效，未保存。",SHOP_SIGNATURE_INVALID:"签名已过期或不匹配，请重试。",
     SHOP_ADMIN_SESSION_UNAVAILABLE:"后台登录暂不可用。请稍后再试。",SHOP_MEMBER_SESSION_UNAVAILABLE:"会员商城登录暂不可用。请稍后再试。",SHOP_SESSION_UNAVAILABLE:"商城登录暂不可用。请稍后再试。",
     INVALID_LISTING_GATE:"请输入大于 0、最多 18 位小数的 SO 数量。",LISTING_GATE_CHANGED:"门槛已变化，请刷新后重试。",
     LISTING_GATE_UNSET:"管理员尚未设置 SO 门槛，暂不开放上架。",LISTING_SO_LOW:"钱包 SO 余额低于当前商品上架门槛，未提交或上架。",
     LISTING_CHAIN_UNAVAILABLE:"暂时无法核验链上余额，本次未提交或上架，请稍后再试。",
     INVALID_STORE:"请输入 1–60 字的店铺名称。",INVALID_STORE_GATE:"请输入有效的 SO 数量。",STORE_ALREADY_OPEN:"这个会员已经开通过店铺，请刷新查看。",
     STORE_GATE_CHANGED:"开店门槛刚更新，请刷新后重试。",STORE_GATE_UNSET:"管理员尚未设置开店门槛。",STORE_SO_LOW:"登录的钱包 SO 余额低于开店门槛。",
     STORE_CHAIN_UNAVAILABLE:"暂无法核验链上 SO 余额，未开店。",STORE_NOT_FOUND:"店铺不存在或暂未开放。",
     SHOP_INPUT_INVALID:"提交内容未通过检查，未收到成功确认。请检查照片后再试。",
     INVALID_LISTING_PHOTO:"图片格式或大小不符合上传要求，请重新选择。",LISTING_CHANGED:"这件商品的状态已变化，请刷新列表再操作。",INVALID_LISTING:"商品名称或说明无效，未保存。",INVALID_LISTING_PRICE:"请输入至少一种大于 0 的 USDT 或 USDC 售价。",LISTING_PRICE_REQUIRED:"请联系商品会员先填写售价，再审核通过。",LISTING_FULFILLMENT_REQUIRED:"请会员先选择商品类型。",INVALID_SELLER_STOCK:"初始可售库存无效。",SELLER_STOCK_REQUIRED:"请先由卖家填写库存。",INVALID_LISTING_FULFILLMENT:"请选择线上服务或实物商品。",
     INVALID_ORDER_TRANSITION:"订单状态已变化，请刷新。",INVALID_STOCK_BALANCE:"调整后库存不能小于零。"
   })[error.message]??"结果待确认，重新查看状态后再继续。");
  }finally{if(jobs.get(key)===job){jobs.delete(key);syncButtons(key);}busyUI(false);}
 }
 function draftForm(){
  const form=node("form");form.className="card product-form";
  const title=node("h3","新增测试商品");
  const label=node("label","商品名称");label.htmlFor="draft-title";
  const input=node("input");input.id="draft-title";input.name="title";input.required=true;
  input.maxLength=100;input.autocomplete="off";input.placeholder="例如：测试笔记本";
  const help=node("p","先保存为未上架草稿。补库存后，再单独签名上架。");
  const submit=node("button","保存草稿");submit.type="submit";
  form.append(title,help,label,input,submit);
  form.onsubmit=event=>{
   event.preventDefault();
   const name=input.value.trim();
   if(!name||name.length>100||/[\x00-\x1f\x7f]/.test(name)){note("请输入 1–100 个字符的商品名称。");return;}
   const display="测试商品 · "+name;
   if(drafts.has(display)&&form.shopItems.some(item=>item.sku===drafts.get(display))){note("这个草稿已存在，请在下方管理。");return;}
   if(!drafts.has(display))drafts.set(display,"trial-"+crypto.randomUUID().replaceAll("-",""));
   return withButton(submit,()=>act("product",[drafts.get(display),display,false]));
  };
  return form;
 }
 // Reconcile keyed rows without remounting either list or touching unchanged cards.
 function reconcile(host,cache,rows,id,adm,build,empty){
  const wanted=new Set(rows.map(row=>row[id]));
  for(const [key,old] of cache){if(!wanted.has(key)){old.element.remove();cache.delete(key);}}
  if(rows.length&&host.emptyRow){host.emptyRow.remove();host.emptyRow=null;}
  for(let i=0;i<rows.length;i++){
   const row=rows[i], key=row[id], signature=JSON.stringify([adm,row]);
   const old=cache.get(key);
   let element=old?.element;
   if(!old||old.signature!==signature){
    element=build(row);
    if(old)old.element.replaceWith(element);
    cache.set(key,{element,signature});
   }
   const position=host.children[i];
   if(position!==element)host.insertBefore(element,position??null);
  }
  if(!rows.length&&empty&&!host.emptyRow?.isConnected){host.emptyRow=node("p",empty);host.append(host.emptyRow);}
 }
 const photoTypes=new Set(["image/jpeg","image/jpg","image/pjpeg","image/png","image/webp","image/heic","image/heif","image/avif"]);
 const photoExtensions=/\.(jpe?g|png|webp|heic|heif|avif)$/i;
 const photoMaxBytes=30*1024*1024;
 function photoInputError(file){
  if(!file||!file.size)return "EMPTY";
  if(file.size>photoMaxBytes)return "SIZE";
  if(!photoTypes.has(String(file.type).toLowerCase())&&(!["","application/octet-stream"].includes(file.type)||!photoExtensions.test(file.name)))return "TYPE";
  return null;
 }
 function encodeWithWorker(workerTask,canvas,ctx,quality){
  return new Promise((resolve,reject)=>{
   const id=++workerTask.id;
   const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data.buffer;
   const worker=workerTask.worker;
   const finish=(fn,value)=>{clearTimeout(timer);worker.removeEventListener("message",message);worker.removeEventListener("error",failed);worker.removeEventListener("messageerror",failed);fn(value);};
   const failed=()=>finish(reject,Error("ENCODE"));
   const message=e=>{if(e.data?.id!==id)return;if(e.data.error||!(e.data.result instanceof ArrayBuffer))return failed();finish(resolve,e.data.result);};
   const timer=setTimeout(failed,20000);
   worker.addEventListener("message",message);worker.addEventListener("error",failed);worker.addEventListener("messageerror",failed);
   try{worker.postMessage({id,pixels,width:canvas.width,height:canvas.height,quality:Math.round(quality*100)},[pixels]);}catch{failed();}
  });
 }
 function webpDataUrl(buffer){
  const bytes=new Uint8Array(buffer);if(bytes.length>48000)return null;
  let binary="";for(let i=0;i<bytes.length;i+=4096)binary+=String.fromCharCode(...bytes.subarray(i,i+4096));
  return "data:image/webp;base64,"+btoa(binary);
 }
 // Chrome can wrap a Canvas sRGB image in VP8X + ICCP. Keep only its static VP8 image
 // chunk, producing the same format the existing server and SQL already validate.
 function normalizeListingPhoto(data){
  const prefix="data:image/webp;base64,";
  if(typeof data!=="string"||!data.startsWith(prefix)||data.length>1500000)return null;
  try{
   const src=Uint8Array.from(atob(data.slice(prefix.length)),c=>c.charCodeAt(0));
   const v=new DataView(src.buffer), tag=at=>String.fromCharCode(...src.subarray(at,at+4));
   if(src.length<34||tag(0)!=="RIFF"||tag(8)!=="WEBP"||v.getUint32(4,true)!==src.length-8)return null;
   let vp8=null,extension=false,icc=false;
   for(let at=12;at<src.length;){
    if(at+8>src.length)return null;
    const code=tag(at),len=v.getUint32(at+4,true),end=at+8+len+(len%2);
    if(end>src.length)return null;
    if(code==="VP8X"&&!extension&&at===12&&len===10&&src[at+8]===0x20){extension=true;}
    else if(code==="ICCP"&&extension&&!icc&&!vp8&&len>0){icc=true;}
    else if(code==="VP8 "&&!vp8&&(!extension||icc)){
     if(len<10||end!==src.length)return null;
     const f=src[at+8]|src[at+9]<<8|src[at+10]<<16;
     const w=v.getUint16(at+14,true)&0x3fff,h=v.getUint16(at+16,true)&0x3fff;
     if((f&1)!==0||(f>>>5)>len-10||src[at+11]!==0x9d||src[at+12]!==0x01||src[at+13]!==0x2a||!w||w>800||!h||h>800)return null;
     vp8=src.subarray(at,end);
    }else return null;
    at=end;
   }
   if(!vp8||12+vp8.length>48000)return null;
   const out=new Uint8Array(12+vp8.length);
   out.set(src.subarray(0,12));out.set(vp8,12);new DataView(out.buffer).setUint32(4,out.length-8,true);
   let binary="";for(let at=0;at<out.length;at+=4096)binary+=String.fromCharCode(...out.subarray(at,at+4096));
   return btoa(binary);
  }catch{return null;}
 }
 async function encodePhoto(file){
  const inputError=photoInputError(file);if(inputError)throw Error(inputError);
  const url=URL.createObjectURL(file);let workerTask,canvas;
  try{
   const img=new Image();
   await new Promise((resolve,reject)=>{
    const done=(f)=>{clearTimeout(timer);img.onload=img.onerror=null;f();};
    const timer=setTimeout(()=>done(()=>reject(Error("DECODE"))),20000);
    img.onload=()=>done(resolve);img.onerror=()=>done(()=>reject(Error("DECODE")));img.src=url;
   });
   if(!img.naturalWidth||!img.naturalHeight)throw Error("DECODE");
   if(img.naturalWidth*img.naturalHeight>65000000)throw Error("PIXELS");
   canvas=document.createElement("canvas");const ctx=canvas.getContext("2d",{alpha:false});
   if(!ctx)throw Error("ENCODE");
   let native=true;
   for(const [limit,quality] of [[800,.79],[680,.72],[560,.68],[440,.59],[360,.55],[320,.5],[280,.46],[240,.41],[180,.35]]){
    const scale=Math.min(1,limit/Math.max(img.naturalWidth,img.naturalHeight));
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    if(native){
     try{const data=canvas.toDataURL("image/webp",quality);const safe=normalizeListingPhoto(data);if(safe)return safe;native=typeof data==="string"&&data.startsWith("data:image/webp;base64,");}catch{native=false;}
    }
    // Some iPhone wallet browsers can decode WebP but cannot encode it. Use the
    // same-origin, separate local worker; never send the original photo to a third party.
    if(!native){
     workerTask??={worker:new Worker(new URL("./photo-codec-20261223/worker.js",location.href),{type:"module"}),id:0};
     const data=webpDataUrl(await encodeWithWorker(workerTask,canvas,ctx,quality));
     const safe=normalizeListingPhoto(data);if(safe)return safe;
    }
   }
   // A native encoder may return a noncanonical WebP container even at low quality.
   workerTask??={worker:new Worker(new URL("./photo-codec-20261223/worker.js",location.href),{type:"module"}),id:0};
   const safe=normalizeListingPhoto(webpDataUrl(await encodeWithWorker(workerTask,canvas,ctx,.45)));if(safe)return safe;
   throw Error("ENCODE");
  }finally{workerTask?.worker.terminate();if(canvas){canvas.width=1;canvas.height=1;}URL.revokeObjectURL(url);}
 }
 function photoErrorMessage(file,error){
  const name=file?.name||"照片";
  const messages={EMPTY:"文件为空",SIZE:"原图超过 30 MB",TYPE:"不支持此文件格式",PIXELS:"照片分辨率过高，请适当缩小",DECODE:"当前钱包浏览器无法读取这张照片；建议选普通 JPEG 或截图",ENCODE:"照片压缩失败，请重试或选择另一张"};
  return name+"："+(messages[error?.message]||"照片处理失败，请重试")+"。已填内容和已选照片保留。";
 }
 function photoGallery(item,adm){
  const area=node("div");area.className="listing-photo-gallery";area.id="listing-gallery-"+item.id;area.hidden=true;
  const shell=node("div");
  let loaded=false;
  const setOpen=open=>{
   area.hidden=!open;
   c.textContent=open?"收起商品照片":"查看商品照片";
   c.setAttribute("aria-expanded",String(open));
  };
  const c=button("查看商品照片",async()=>{
   if(!area.hidden){setOpen(false);return;}
   if(loaded){setOpen(true);return;}
   await act(adm?"listing_admin_photos":"listing_member_photos",[item.id],data=>{
    if(!shell.isConnected||data?.id!==item.id||!Array.isArray(data.photos)||data.photos.length>3)return;
    const imgs=data.photos.filter(s=>typeof s==="string"&&s.length<=64000&&/^[A-Za-z0-9+/]+={0,2}$/.test(s)).map((s,i)=>{
      const img=node("img");img.alt=item.title+" · 照片 "+(i+1);img.src="data:image/webp;base64,"+s;img.loading="lazy";return img;
    });
    area.replaceChildren(...(imgs.length?imgs:[node("p","该商品暂无照片。")]));
    loaded=true;setOpen(true);
   });
  });
  c.setAttribute("aria-controls",area.id);c.setAttribute("aria-expanded","false");
  shell.append(c,area);return shell;
 }
 // Buyer-facing covers use the existing authenticated, read-only photo endpoint.
 // Never auto-sign, quote, order, or expose photos beyond server-approved access.
 const catalogPhotoQueue=[];
 let catalogPhotoActive=0,catalogPhotoObserver;
 const catalogPhotoTasks=new WeakMap();
 function clearCatalogPhotoQueue(){
  catalogPhotoObserver?.disconnect();catalogPhotoObserver=undefined;catalogPhotoQueue.length=0;
 }
 function pumpCatalogPhotos(){
  while(catalogPhotoActive<2&&catalogPhotoQueue.length){
   const task=catalogPhotoQueue.shift();
   if(!task.current())continue;
   catalogPhotoActive++;
   void task.run().finally(()=>{catalogPhotoActive--;pumpCatalogPhotos();});
  }
 }
 function watchCatalogCover(card,request){
  catalogPhotoTasks.set(card,request);
  if(typeof IntersectionObserver==="function"){
   catalogPhotoObserver??=new IntersectionObserver(entries=>{
    for(const e of entries)if(e.isIntersecting){catalogPhotoObserver?.unobserve(e.target);catalogPhotoTasks.get(e.target)?.();}
   },{rootMargin:"120px"});
   catalogPhotoObserver.observe(card);
  }else setTimeout(request,0);
 }
 async function catalogWalletCheck(selected,address,start){
  let timer;
  try{return await Promise.race([checkHandoffWallet(start,selected,address),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("WALLET_TIMEOUT")),5000);})]);}
  finally{clearTimeout(timer);}
 }
const SELLER_DRAFT_ASSETS=['USDT','USDC','SO'];
const PRICE_KEYS={USDT:'price_usdt',USDC:'price_usdc',SO:'price_so'};
const exactRaw=x=>typeof x==='string'&&/^[1-9][0-9]{0,24}$/.test(x)&&BigInt(x)<=10n**24n;
function sellerDraftPolicy(p){
 if(p===undefined||p===null)return null; // old API: stablecoins only
 if(p.so_checkout_enabled!==false||!Array.isArray(p.allowed)||p.allowed.some(a=>!SELLER_DRAFT_ASSETS.includes(a))||new Set(p.allowed).size!==p.allowed.length||![p.policy_revision,p.listing_policy_revision].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('币种策略暂不可用，请刷新商城。');
 return {allowed:[...p.allowed],revision:p.policy_revision,listingRevision:p.listing_policy_revision};
}
function sellerDraftHasPrice(item){
 const p=sellerDraftPolicy(item?.currency_policy),assets=p?.allowed??['USDT','USDC'];
 return assets.some(a=>exactRaw(item?.[PRICE_KEYS[a]]));
}
function sellerDraftPriceText(item,format){
 const p=sellerDraftPolicy(item?.currency_policy),assets=p?.allowed??(item?.so_checkout_enabled===false?SELLER_DRAFT_ASSETS:['USDT','USDC']);
 return assets.filter(a=>exactRaw(item?.[PRICE_KEYS[a]])).map(a=>format(item[PRICE_KEYS[a]])+' '+a).join(' / ')||'卖家尚未设置售价';
}
function sellerFeeBps(policy,asset){
 const value=policy?.fee_bps?.[asset];
 return Number.isSafeInteger(value)&&value>=0&&value<10000?value:null;
}
function sellerFeeRateText(policy,asset){
 const bps=sellerFeeBps(policy,asset);
 return bps===null?"费率暂未核验":String(bps/100)+"%"+(bps===0?"（免平台手续费）":"");
}
function sellerFeeOverview(policy){
 return ["SO","USDT","USDC"].map(a=>a+" "+sellerFeeRateText(policy,a)+(Array.isArray(policy?.allowed)&&!policy.allowed.includes(a)?"（未启用）":"")).join(" · ");
}
function sellerFeeBreakdown(policy,asset,raw,format){
 const bps=sellerFeeBps(policy,asset),rate=sellerFeeRateText(policy,asset);
 if(bps===null)return asset+" · "+rate+"；以实际订单报价为准。";
 if(!exactRaw(raw))return asset+" · 平台费率 "+rate+"；填写售价后显示预计实收。";
 const gross=BigInt(raw),fee=gross*BigInt(bps)/10000n;
 return asset+" · 售价 "+format(raw)+" · 平台费 "+rate+" / "+format(String(fee))+" · 预计实收 "+format(String(gross-fee))+" "+asset;
}
function mountSellerDraftPrice({document,section,item,policy,format,parse}){
 const p=sellerDraftPolicy(policy),allowed=p?.allowed??['USDT','USDC'],inputs={},clears={},feeRows={};let feePolicy=policy;
 const make=(tag,t)=>{const n=document.createElement(tag);if(t!==undefined)n.textContent=t;return n};
 for(const a of SELLER_DRAFT_ASSETS){
  if(a==='SO'&&!p)continue;
  const old=exactRaw(item?.[PRICE_KEYS[a]]),label=make('label',a+' 单件售价');
  if(!allowed.includes(a)){
   label.textContent=a+'：管理员未允许此币种';
   section.append(label);
   if(old&&a!=='SO'){
    const cb=make('input');cb.type='checkbox';const c=make('label','重新送审时确认清除旧 '+a+' 售价');c.prepend(cb);section.append(c);clears[a]=cb;
   }
   continue;
  }
  const input=make('input');input.type='text';input.inputMode='decimal';input.maxLength=26;input.id='seller-price-'+a+(item?.id?'-'+item.id:'');label.htmlFor=input.id;
  input.placeholder='例如 10.50；暂不接受可留空';input.value=old?format(item[PRICE_KEYS[a]]):'';const fee=make('p');fee.className='seller-fee-preview';fee.setAttribute('aria-live','polite');section.append(label,input,fee);inputs[a]=input;feeRows[a]=fee;
  input.addEventListener('input',()=>refreshFee(a));
 }
 function refreshFee(a){let raw=null;try{raw=inputs[a].value.trim()?parse(inputs[a].value.trim()):null}catch{}feeRows[a].textContent=sellerFeeBreakdown(feePolicy,a,raw,format)}
 function updateFeePolicy(next){feePolicy=next;for(const a of Object.keys(feeRows))refreshFee(a)}
 updateFeePolicy(policy);
 section.append(make('p',p?'平台手续费从卖家成交款扣除，链上 Gas 由钱包另行显示。价格由卖家填写；费率只影响新订单，已有订单维持原约定。':'至少填写一种币种的单件售价。管理员审核商品；平台手续费从卖家成交款扣除。'));
 const read=()=>{
  const values={USDT:null,USDC:null};
  for(const [a,box] of Object.entries(clears))if(!box.checked)throw Error('请确认清除停用币种的旧售价：'+a);
  for(const [a,i] of Object.entries(inputs))values[a]=i.value.trim()?parse(i.value.trim()):null;
  if(!Object.entries(values).some(([a,v])=>allowed.includes(a)&&exactRaw(v)))throw Error('请填写至少一种当前允许币种的大于0单价。');
  return values;
 };
 return {read,inputs,clears,updateFeePolicy};
}

 function sellerPriceText(item){return sellerDraftPriceText(item,rawFmt); }
 function sellerDeliveryText(item){return item.seller_fulfillment==="digital"?"线上服务 · 无需物流":item.seller_fulfillment==="physical"?"实物商品 · 物流配送":"卖家尚未选择交付类型";}
 function catalogProductCard(item,canPurchase){
  const card=node("article");card.className="card catalog-product";
  card.dataset.favoriteKind="product";card.dataset.favoriteId=item.id;
  const details=node("details"),summary=node("summary"),cover=node("div");
  summary.className="catalog-summary";cover.className="catalog-thumb";
  const placeholder=node("span","正在加载商品图片…");placeholder.className="catalog-placeholder";
  cover.append(placeholder);const title=node("h3",item.title);title.className="catalog-title";
  const meta=node("div");meta.className="catalog-meta";
  const delivery=node("p",sellerDeliveryText(item));delivery.className="catalog-delivery";
  const priceText=sellerPriceText(item),price=node("p");price.className="catalog-price";
  price.setAttribute("aria-label",priceText);
  for(const value of priceText.split(" / ")){
   const row=node("span");row.className="catalog-price-row";
   const parts=value.match(/^([0-9.]+) (USDT|USDC|SO)$/);
   if(parts){const amount=node("span",parts[1]),asset=node("span",parts[2]);amount.className="catalog-amount";asset.className="catalog-currency";row.append(amount," ",asset);}
   else {row.textContent=value;row.classList.add("catalog-no-price");}
   price.append(row);
  }
  const more=node("span");more.className="catalog-more";more.setAttribute("aria-hidden","true");more.append(node("span","查看详情"),node("span","＋"));
  meta.append(delivery,title,price,more);summary.append(cover,meta);details.append(summary);
  const panel=node("div");panel.className="catalog-detail";panel.append(node("p",item.description));
  const gallery=node("div");gallery.className="listing-photo-gallery catalog-detail-images";gallery.hidden=true;panel.append(gallery);
  const retry=node("button","重试加载商品图片");retry.type="button";retry.hidden=true;panel.append(retry);
  if(canPurchase){
   if(ownListingIds.has(item.id)){
    const msg=node("p","这是你自己店铺的商品，不能用同一个钱包购买。");msg.className="status";panel.append(msg);
    if(!storeRoute)panel.append(button("管理我的商品",()=>chooseView(ownStore?"store-products":"store")));
    else{const link=node("a","返回会员商城管理商品");link.href="./";link.onclick=e=>{if(!ordinaryNavigation(e)||!validMemberNavigation())return;e.preventDefault();void switchStoreRoute(null,"store-products");};panel.append(link);}
   }else attachOffer(panel,item);
  }
  details.append(panel);card.append(details);
  const session=shopSession,selected=wallets?.current(),start=version;
  if(canPurchase&&!storeRoute){
   const storeStatus=node("p","");storeStatus.setAttribute("role","status");
   const enterStore=button("进入商家店铺",async()=>{
    if(!current()||storeRoute)return;
    enterStore.disabled=true;storeStatus.textContent="";
    try{
     const res=await fetch(config.endpoint+"/functions/v1/wallet-guest-catalog",{method:"POST",cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(5000),headers:{"Content-Type":"application/json",apikey:config.publishableKey},body:JSON.stringify({op:"member_store_lookup",session:session.token,listing:item.id})});
     if(!current())return;
     if(!res.ok)throw Error("STORE_LOOKUP");
     const data=(await res.json())?.result;if(!current()||!data)throw Error("STORE_LOOKUP");
     if(data.store===null){storeStatus.textContent="该商家暂未开放独立店铺。";return;}
     if(typeof data.store!=="string"||! /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(data.store))throw Error("STORE_LOOKUP");
     await switchStoreRoute(data.store,"catalog");
    }catch{if(current())storeStatus.textContent="暂时无法打开店铺，请稍后再试。";}
    finally{if(current())enterStore.disabled=false;}
   });
   enterStore.className="catalog-store-entry";panel.prepend(enterStore,storeStatus);
  }
  let state="idle";
  function current(){return card.isConnected&&version===start&&shopSession===session&&session?.role==="member"&&session.expiresAt>Date.now()&&selected&&wallets?.current()===selected&&!adminMode;}
  const setCoverMessage=message=>{cover.replaceChildren(placeholder);placeholder.textContent=message;};
  async function run(){
   if(!current())return;state="loading";retry.hidden=true;
   try{
    await catalogWalletCheck(selected,session.address,start);if(!current())return;
    const res=await fetch(config.endpoint+"/functions/v1/wallet-shop",{method:"POST",cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(10000),headers:{"Content-Type":"application/json",apikey:config.publishableKey,"x-siduo-shop-session":session.token},body:JSON.stringify({operation:"listing_member_photos",args:[item.id]})});
    if(!res.ok)throw Error("PHOTO_UNAVAILABLE");const body=await res.json();
    await catalogWalletCheck(selected,session.address,start);if(!current())return;
    const data=body?.data;if(data?.id!==item.id||!Array.isArray(data.photos)||data.photos.length>3)throw Error("PHOTO_FORMAT");
    const photos=data.photos.filter(s=>typeof s==="string"&&s.length<=64000&&/^[A-Za-z0-9+/]+={0,2}$/.test(s));
    if(!photos.length){setCoverMessage("暂无商品图片");gallery.replaceChildren();gallery.hidden=true;state="done";return;}
    const img=(s,i)=>{const e=node("img");e.alt=item.title+" · 照片 "+(i+1);e.src="data:image/webp;base64,"+s;e.loading="lazy";e.decoding="async";return e;};
    const first=img(photos[0],0);first.addEventListener("error",()=>{if(current()){setCoverMessage("商品图片无法显示");state="error";retry.hidden=false;}},{once:true});
    cover.replaceChildren(first);gallery.replaceChildren(...photos.map(img));gallery.hidden=false;state="done";
   }catch{if(current()){setCoverMessage("商品图片加载失败");state="error";retry.hidden=false;}}
  }
  function request(){
   if(state==="queued"||state==="loading"||state==="done"||!current())return;
   state="queued";setCoverMessage("正在加载商品图片…");catalogPhotoQueue.push({current,run});pumpCatalogPhotos();
  }
  retry.onclick=request;
  details.addEventListener("toggle",()=>{if(details.open&&state==="idle")request();});
  watchCatalogCover(card,request);return card;
 }
 function listingForm(item,globalCurrencyPolicy){
  const form=node("form");form.className="listing-form card";
  const title=node("input"),description=node("textarea");
  for(const [input,id,label,max,value] of [[title,"listing-name","商品名称",100,item?.title],[description,"listing-desc","商品介绍",1200,item?.description]]){
   const key=id+(item?"-"+item.id:""),caption=node("label",label);caption.htmlFor=key;
   input.id=key;input.maxLength=max;input.required=true;input.value=value??"";form.append(caption,input);
  }
  const deliveryLabel=node("label","商品类型（必选）"),delivery=node("select");delivery.id="seller-fulfillment"+(item?"-"+item.id:"");deliveryLabel.htmlFor=delivery.id;delivery.required=true;
  for(const [value,label] of [["","请选择商品类型"],["digital","线上服务（无需物流）"],["physical","实物商品（物流配送）"]]){const option=node("option",label);option.value=value;delivery.append(option);}
  delivery.value=item?.seller_fulfillment??"";form.append(deliveryLabel,delivery);
  const stock=node("input");stock.type="number";stock.min="0";stock.max="100000";stock.step="1";stock.inputMode="numeric";stock.required=!item;stock.id="seller-initial-stock";
  if(!item){const label=node("label","初始可售库存（件／份）");label.htmlFor=stock.id;form.append(label,stock,node("p","库存由你填写；线上服务也可填写可售份数。商品审核后可独立调整库存，不必重新送审。"));}
  const priceSection=node("fieldset");priceSection.className="listing-seller-prices";priceSection.append(node("legend","商品售价（会员自主定价）"));
  const sellerFields=mountSellerDraftPrice({document,section:priceSection,item,policy:item?.currency_policy??globalCurrencyPolicy,format:rawFmt,parse:configRaw});form.updateSellerFeePolicy=sellerFields.updateFeePolicy;form.append(priceSection);
  const photos=node("input"),photoLabel=node("label","商品照片（最多 3 张，每张原图 30 MB）");
  photos.type="file";photos.multiple=true;photos.accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,.jpg,.jpeg,.png,.webp,.heic,.heif,.avif";
  photos.id="listing-photos"+(item?"-"+item.id:"");photoLabel.htmlFor=photos.id;
  const help=node("p",item?"照片自动压缩。选择新照片会替换原照片；不选则保留。":"可直接选择手机相册或拍照。照片自动压缩后与介绍一起送审。");
  form.append(photoLabel,photos,help);
  const selectState=node("p");selectState.setAttribute("role","status");
  const filesList=node("ul");filesList.className="listing-photo-selection";filesList.setAttribute("aria-label","已选商品照片");
  const submit=node("button",item?"修改并重新送审":"提交审核");submit.type="submit";
  const status=node("p");status.className="listing-submit-status";status.setAttribute("role","status");status.setAttribute("aria-live","polite");
  let selectedFiles=[],removeExisting=false,packing=false;
  const removeSaved=node("button","移除已保存照片");removeSaved.type="button";removeSaved.setAttribute("aria-pressed","false");
  const feedback=s=>{
   if(status.isConnected||!item){status.textContent=s;return;}
   const row=listingRows.get(item.id)?.element;if(!row)return;
   let result=row.querySelector(".listing-item-result");
   if(!result){result=node("p");result.className="listing-item-result";result.setAttribute("role","status");row.append(result);}
   result.textContent=s;
  };
  const formNote=s=>{note(s);feedback(s);};
  function renderPhotos(message){
   const rows=selectedFiles.map((file,i)=>{
    const li=node("li"),label=node("span",file.name);
    const remove=node("button","移除");remove.type="button";remove.disabled=packing;
    remove.setAttribute("aria-label","移除照片："+file.name+"（第 "+(i+1)+" 张）");
    remove.onclick=()=>{
     if(packing)return;
     selectedFiles=selectedFiles.filter((_,j)=>j!==i);
     photos.value="";
     renderPhotos("已移除 "+file.name+"。");
     const next=filesList.querySelectorAll("button")[Math.min(i,selectedFiles.length-1)]??photos;
     next.focus();
    };
    li.append(label,remove);return li;
   });
   filesList.replaceChildren(...rows);filesList.hidden=!rows.length;
   removeSaved.disabled=packing;removeSaved.setAttribute("aria-pressed",String(removeExisting));
   removeSaved.textContent=removeExisting?"取消移除已保存照片":"移除已保存照片";
   selectState.textContent=message??(removeExisting?"已标记移除，提交审核后才生效。":selectedFiles.length?"已选 "+selectedFiles.length+" 张照片。":"尚未选择新照片。");
  }
  photos.onchange=()=>{
   if(packing)return;
   const incoming=[...(photos.files??[])];
   if(incoming.length>3){photos.value="";renderPhotos("一次最多 3 张。本次未更新已选照片。");return;}
   const invalid=incoming.find(f=>photoInputError(f));
   if(invalid){photos.value="";renderPhotos(photoErrorMessage(invalid,Error(photoInputError(invalid))));return;}
   if(incoming.length){selectedFiles=incoming;removeExisting=false;}
   renderPhotos();
  };
  if(item){
   removeSaved.onclick=()=>{
    if(packing)return;
    if(selectedFiles.length){renderPhotos("已选新照片会替换原照片；先移除已选照片，才可标记仅删除。");return;}
    removeExisting=!removeExisting;renderPhotos();
   };
   form.append(removeSaved);
  }
  form.append(selectState,filesList,submit,status);
  form.listingValues=[title,description];
  form.addEventListener("reset",()=>{
   selectedFiles=[];removeExisting=false;renderPhotos();
  });
  renderPhotos();
  form.onsubmit=async event=>{
   event.preventDefault();
   const name=title.value.trim(),detail=description.value.trim().replace(/\r\n?/g,"\n");
   if(!name||!detail||[...name].length>100||[...detail].length>1200||/[\x00-\x1f\x7f]/.test(name)||/[\x00-\x09\x0b-\x1f\x7f]/.test(detail)){formNote("请填写商品名称和介绍，不要填写联络或付款资料。");return;}
   if(!["physical","digital"].includes(delivery.value)){formNote("请选择商品类型。");return;}
   const stockText=stock.value.trim();
   if(!item&&(!/^(0|[1-9][0-9]{0,5})$/.test(stockText)||Number(stockText)>100000)){formNote("请填写 0 至 100000 的初始库存数量。");return;}
   let prices;try{prices=sellerFields.read();}catch(e){formNote(e.message==="invalid"?"请填写至少一种大于 0 的有效单件售价。":String(e.message));return;}
   if(item?.status==="approved"&&!window.confirm("修改后商品会先下架，重新审核通过才展示。继续？"))return;
   const id=item?.id??(listingDraftId??=crypto.randomUUID());
   return withButton(submit,async()=>{
    packing=true;photos.disabled=true;renderPhotos();const files=[...selectedFiles];
    try{
     const args=[id,item?.revision??0,name,detail];
     if(files.length){
      feedback("正在处理商品照片…");
      const packed=[];
      for(const f of files){try{packed.push(await encodePhoto(f));}catch(error){formNote(photoErrorMessage(f,error));return;}}
      args.push(packed);
     }else if(removeExisting)args.push([]);else args.push(null);
     args.push({...prices,fulfillment:delivery.value,...(!item?{stock:Number(stockText)}:{})});
     feedback("正在提交审核…");
     await act("listing_save",args,undefined,undefined,feedback);
    }finally{packing=false;photos.disabled=false;renderPhotos();}
   });
  };
  return form;
 }
 function gateForm(gate){
  const form=node("form");form.className="listing-form card";
  const label=node("label","上架最低 SO 余额");label.htmlFor="listing-minimum";
  const input=node("input");input.id="listing-minimum";input.inputMode="decimal";input.maxLength=27;input.required=true;
  input.value=gate.minimum??"";
  const b=node("button","保存 SO 门槛");b.type="submit";
  form.append(label,input,node("p","只读取 BNB Smart Chain 主网钱包的 SO 余额，不扣款、不锁仓。"),b);
  form.onsubmit=event=>{
   event.preventDefault();const value=input.value.trim();
   if(!/^(0|[1-9][0-9]{0,7})(\.[0-9]{1,18})?$/.test(value)||!/[1-9]/.test(value)){note("请输入大于 0 的 SO 数量，最多 18 位小数。");return;}
   if(!window.confirm("将会员商品提交和审核的最低余额设为 "+value+" SO？"))return;
   return withButton(b,()=>act("listing_gate_set",[value,gate.revision]));
  };
  return form;
 }
 function mountSkuMerchantEditor(host,policy){
  const active=shopSession,key=JSON.stringify(policy?.allowed??[]);
  if(!active||active.role!=="member"||host.skuKey===key)return;
  host.skuKey=key;host.querySelector(".merchant-sku-root")?.remove();
  const root=node("div");root.className="merchant-sku-root";host.append(root);
  const ctx=brandContext(root,active);
  queueVisibleRead(root,"sku-editor",async()=>{try{
   const mod=await import("./merchant-sku-20261230.mjs?v=sku-plain-language-20270101");
   if(ctx.alive())await mod.mountSkuEditor({host:root,api:mod.makeSkuApi(ctx),alive:ctx.alive,allowedAssets:Array.isArray(policy?.allowed)?policy.allowed:["SO","USDT","USDC"],onCreated:async()=>{if(ctx.alive()){host.skuKey=undefined;await act("member_dashboard",[],d=>renderDashboard(d,false));}}});
  }catch{if(ctx.alive())root.replaceChildren(node("p","多规格商品设置暂未读取；普通商品管理照常。"));}});
 }
 function renderSkuPublicCatalog(catalog){
  const active=shopSession,epoch=++skuCatalogEpoch,host=el("listing-catalog");
  const rows=catalog.filter(x=>!["51425928-1bc0-4e91-b285-ceb18ebde3be","b21060e1-cea4-40cc-b7ad-c375eee5997d"].includes(x.id));
  const ctx=brandContext(host,active),current=()=>ctx.alive()&&epoch===skuCatalogEpoch&&!storeRoute;
  const render=(grouping,mod)=>{if(!current())return;
   reconcile(host,listingCatalog,grouping,"id",false,row=>row.item?catalogProductCard(row.item,true):mod.renderSkuGroupCard({document,row,buildCard:(item,skuMeta)=>catalogProductCard(item,true,skuMeta),priceText:sellerPriceText}),"暂无已上架的会员商品。");
  };
  void(async()=>{try{
   const mod=await import("./merchant-sku-20261230.mjs?v=sku-plain-language-20270101");if(!current())return;
   const meta=await mod.makeSkuApi(ctx)({op:"catalog",listingIds:rows.map(x=>x.id)});
   if(!current())return;render(mod.groupCatalogRows(rows,meta),mod);
  }catch{render(rows.map(item=>({id:"listing:"+item.id,item})),null);}})();
 }
 function renderListings(data,adm,suggestedStoreName=""){
  const rows=adm?data?.queue:data?.mine,catalog=data?.catalog;
  if(!Array.isArray(rows)||(!adm&&!Array.isArray(catalog))){clearListings();return;}
  listingsReady=true;
  if(!adm){ownListingIds=new Set(rows.map(x=>x.id));merchantRows=rows.filter(x=>!["51425928-1bc0-4e91-b285-ceb18ebde3be","b21060e1-cea4-40cc-b7ad-c375eee5997d"].includes(x.id));}
  el("listing-title").textContent=adm?"会员商品审核":"我的商品";
  const gate=data.gate;
  const configured=gate&&typeof gate.minimum==="string";
  el("listing-hint").textContent=(configured?"最低余额："+gate.minimum+" SO（提交及批准上架时核验）。":"管理员尚未设置 SO 门槛，暂不上架。")+
    (adm?" 最多显示 50 件待审商品。":" 已通过审核的商品仅在会员商城展示。 当前商城手续费："+sellerFeeOverview(data.currency_policy)+"。平台费从卖家成交款扣除，Gas 另计。");
  const host=el(adm?"listing-gate-editor":"listing-form");
  if(adm&&Number.isInteger(gate?.revision)&&host.gateRevision!==gate.revision){host.replaceChildren(gateForm(gate));host.gateRevision=gate.revision;}
  if(adm&&!Number.isInteger(gate?.revision)){host.replaceChildren(node("p","暂时无法读取上架门槛，请先刷新商城管理。"));host.gateRevision=undefined;}
  if(!adm&&configured&&!host.querySelector("form"))host.append(listingForm(undefined,data.currency_policy));
  if(!adm&&configured){host.querySelector("form")?.updateSellerFeePolicy?.(data.currency_policy);mountSkuMerchantEditor(host,data.currency_policy);}
  if(!adm&&!configured){host.replaceChildren();host.skuKey=undefined;}
  reconcile(el("listing-rows"),listingRows,rows,"id",(configured?(adm?"admin-enabled":"member-enabled"):(adm?"admin-paused":"member-paused"))+(adm?"":"|"+suggestedStoreName),item=>{
   const c=node("article");c.className="card listing-details";c.append(node("h3",item.title),node("p",sellerPriceText(item)),node("p",sellerDeliveryText(item)),node("p",Number.isInteger(item.seller_stock)?"卖家可售库存："+item.seller_stock:"卖家尚未设置库存"),node("p",item.description),node("p",listingStates[item.status]??"未知状态"),photoGallery(item,adm));
   if(adm){
    for(const [state,label] of [["approved","审核通过"],["rejected","不予通过"]])c.append(button(label,()=>{if(window.confirm(label+"这件会员商品？"))return act("listing_review",[item.id,item.revision,state]);},state==="approved"&&(!configured||!sellerDraftHasPrice(item)||!["digital","physical"].includes(item.seller_fulfillment)||!Number.isInteger(item.seller_stock)),"listing:"+item.id));
   }else{
    const perPolicy=item.currency_policy??data.currency_policy;
    for(const a of ["SO","USDT","USDC"])if((perPolicy?.allowed??[]).includes(a)&&exactRaw(item[PRICE_KEYS[a]]))c.append(node("p",sellerFeeBreakdown(perPolicy,a,item[PRICE_KEYS[a]],rawFmt)));
    const details=node("details");if(configured){details.append(node("summary","编辑商品"),listingForm(item,data.currency_policy));c.append(details);}
    if(item.status!=="withdrawn")c.append(sellerStockForm(item));
    if(item.status==="approved"){const active=shopSession;if(active?.role==="member"){const ctx=brandContext(c,active);queueVisibleRead(c,"guest-publication",()=>{if(ctx.alive())return import("./merchant-guest-publication-20270102.mjs?v=store-name-20270102-1957").then(m=>{if(ctx.alive())return m.mountGuestPublication({host:c,item,ctx,suggestedStoreName})}).catch(()=>{});});}}
    if(item.status==="approved"&&exactRaw(item.price_so)){const active=shopSession;if(active?.role==="member")queueVisibleRead(c,"seller-credit",()=>{if(c.isConnected&&shopSession===active)return import("./mixed-member-wallet-ui-v4.mjs?v=credit-query-20270102-2045").then(m=>{if(c.isConnected&&shopSession===active)return m.mountSellerCreditConsent({host:c,item,getSession:()=>shopSession===active&&c.isConnected?shopSession:null,publishableKey:config.publishableKey})}).catch(()=>{});});}

    if(item.status!=="withdrawn")c.append(button("下架／撤回",()=>{if(window.confirm("确定撤回这件商品？"))return act("listing_withdraw",[item.id,item.revision]);},false,"listing:"+item.id));
   }
   return c;
  },adm?"暂无待审商品。":"还没有提交商品。");
  if(!adm)queueVisibleRead(el("listing-catalog-panel"),"catalog",()=>{if(shopSession?.role==="member"&&!storeRoute)renderSkuPublicCatalog(catalog)});
 }
 let storefrontRenderEpoch=0;
 function clearStore(){
  el("favorite-store-host")?.replaceChildren();
  storefrontRenderEpoch++;el("storefront-showcase").replaceChildren();el("storefront-showcase").hidden=true;
  storeReady=false;ownStore=false;merchantRows=null;el("storefront-name").textContent="";el("storefront-emblem").textContent="";el("storefront-description").textContent="";el("storefront-description").hidden=true;if(storeRoute)document.title="SIDUO 独立店铺";merchantProductSummary.replaceChildren();merchantTabs.hidden=true;merchantProductSummary.hidden=true;
  el("store-settings").hidden=true;el("storefront").hidden=true;
  for(const id of ["store-editor","storefront-products","storefront-filters","storefront-share"]){const host=el(id);host.replaceChildren();host.storeKey=undefined;}
 }
 function brandContext(host,active){
  const selected=wallets?.current(),start=version;const alive=()=>host.isConnected&&shopSession===active&&active?.role==="member"&&active.expiresAt>Date.now()&&selected===wallets.current()&&start===version;
  return {alive,getSession:()=>alive()?shopSession:null,checkWallet:async()=>{if(!alive())throw Error("SESSION_REQUIRED");await checkHandoffWallet(start,selected,active.address);},publishableKey:config.publishableKey};
 }
 async function loadStorefrontBrand(data,drawEpoch){
  const host=el("storefront"),active=shopSession,ctx=brandContext(host,active);
  try{const mod=await import("./merchant-brand-20261230.mjs?v=merchant-brand-20261230");if(!ctx.alive())return;
   const p=await mod.loadStoreBrand({store:data.id,api:mod.makeBrandApi(ctx)});
   if(!ctx.alive()||storeRoute!==data.id||drawEpoch!==storefrontRenderEpoch)return;
   if(mod.applyBrand({hero:host.querySelector(".storefront-hero"),name:el("storefront-name"),emblem:el("storefront-emblem"),info:el("storefront-info"),description:el("storefront-description"),profile:p})){document.title=p.display_name+" · SIDUO 独立店铺";}
  }catch{/* current original store header remains intact */}
 }
 async function mountOwnBrand(host,store,active){
  const ctx=brandContext(host,active);
  try{const mod=await import("./merchant-brand-20261230.mjs?v=merchant-brand-20261230");if(ctx.alive())await mod.mountBrandEditor({host,store,api:mod.makeBrandApi(ctx),alive:ctx.alive});
  }catch{if(ctx.alive())host.replaceChildren(node("p","店铺装修暂未同步；经营功能正常。"));}
 }
 async function mountOwnShowcase(host,store,active){
  const ctx=brandContext(host,active);
  try{const mod=await import("./merchant-showcase-20261230.mjs?v=merchant-showcase-20261230");if(ctx.alive())await mod.mountShowcaseEditor({host,store,api:mod.makeShowcaseApi(ctx),alive:ctx.alive});}
  catch{if(ctx.alive())host.replaceChildren(node("p","店铺专属展示设置暂未读取。"));}
 }
 function drawStorefront(data){
  if(data?.id!==storeRoute||typeof data.name!=="string"||!Array.isArray(data.items))throw Error("STORE_NOT_FOUND");
  el("favorite-store-host")?.replaceChildren();const drawEpoch=++storefrontRenderEpoch;const showcaseHost=el("storefront-showcase");showcaseHost.replaceChildren();showcaseHost.hidden=true;
  el("storefront").hidden=false;el("storefront-name").textContent=data.name;
  document.title=data.name+" · SIDUO 独立店铺";
  el("workspace-title").textContent="独立店铺";
  el("storefront-emblem").textContent=[...data.name.trim()].slice(0,2).join("")||"SO";
  if(data.storefront_status!=="open"){
    const message=data.storefront_status==="paused"?"此独立店铺暂未开放。该商家的其他商品仍可在会员商城按正常规则浏览购买。":"独立店铺正在核验经营资格，请稍后刷新，或浏览会员商城。";
    el("storefront-info").textContent=message;el("storefront-description").textContent="";el("storefront-description").hidden=true;
    el("storefront-share").replaceChildren();el("storefront-filters").replaceChildren();el("storefront-products").replaceChildren(node("p",message));
    note(message);return;
  }
  const products=data.items.filter(x=>!["51425928-1bc0-4e91-b285-ceb18ebde3be","b21060e1-cea4-40cc-b7ad-c375eee5997d"].includes(x.id));
  const cards=[],containers=[];
  el("storefront-info").textContent="已审核商品 "+products.length+" 件／份";
  const share=button("复制本店链接",async()=>{const url=new URL("./",location.href);url.searchParams.set("store",data.id);try{await navigator.clipboard.writeText(url.href);note("店铺链接已复制。");}catch{note("可复制浏览器地址分享。");}});
  el("storefront-share").replaceChildren(share);
  const saveHost=el("favorite-store-host");if(saveHost){saveHost.replaceChildren();const storeFavorite=node("div");storeFavorite.dataset.favoriteKind="store";storeFavorite.dataset.favoriteId=data.id;saveHost.append(storeFavorite);void ensureFavorites();}
  const filter=node("select"),search=node("input"),label=node("label","商品类型"),searchLabel=node("label","搜索本店商品"),count=node("p"),category=node("select"),categoryLabel=node("label","店铺分类");
  const all=node("option","全部分类");all.value="";category.append(all);categoryLabel.append(category);categoryLabel.hidden=true;
  let categoryById={};
  filter.setAttribute("aria-label","本店商品类型");for(const [v,title] of [["all","全部商品"],["digital","数字服务"],["physical","实物商品"]]){const o=node("option",title);o.value=v;filter.append(o)}
  search.type="search";search.placeholder="搜索商品名称";search.setAttribute("aria-label","搜索本店商品");count.setAttribute("role","status");
  label.append(filter);searchLabel.append(search);el("storefront-filters").replaceChildren(searchLabel,label,categoryLabel,count);
  el("storefront-products").replaceChildren(node("p","正在读取商品规格…"));
  const update=()=>{const q=search.value.trim().toLowerCase();let n=0;for(const {item,card} of cards){card.hidden=!(filter.value==="all"||item.seller_fulfillment===filter.value)||!!category.value&&categoryById[item.id]!==category.value||!!q&&!String(item.title??"").toLowerCase().includes(q);if(card.parentElement?.classList.contains("sku-variant-slot"))card.parentElement.hidden=card.hidden;if(!card.hidden)n++;}
    for(const g of containers)g.outer.hidden=g.children.every(c=>c.card.hidden);count.textContent="共 "+n+" 个规格";};filter.onchange=update;category.onchange=update;search.oninput=update;
  note("已打开会员店铺。");void loadStorefrontBrand(data,drawEpoch);
  const active=shopSession,ctx=brandContext(showcaseHost,active);
  const current=()=>ctx.alive()&&storeRoute===data.id&&drawEpoch===storefrontRenderEpoch;
  void(async()=>{
    const [showcaseResult,skuResult]=await Promise.allSettled([
      (async()=>{const mod=await import("./merchant-showcase-20261230.mjs?v=merchant-showcase-20261230");if(!current())throw Error("STALE");const p=await mod.loadShowcase({store:data.id,api:mod.makeShowcaseApi(ctx)});return {mod,p};})(),
      (async()=>{const mod=await import("./merchant-sku-20261230.mjs?v=sku-plain-language-20270101");if(!current())throw Error("STALE");const meta=await mod.makeSkuApi(ctx)({op:"catalog",listingIds:products.map(x=>x.id)});return {mod,rows:mod.groupCatalogRows(products,meta)};})()
    ]);
    if(!current())return;
    let arranged={order:products.map(x=>x.id),pins:[],categoryById:{},categories:[]};
    if(showcaseResult.status==="fulfilled"){try{const {mod,p}=showcaseResult.value;mod.renderShowcase({host:showcaseHost,profile:p});arranged=mod.organizeProducts(products,p)}catch{}}
    categoryById=arranged.categoryById;
    const options=[all];for(const text of arranged.categories){const o=node("option",text);o.value=text;options.push(o)}category.replaceChildren(...options);category.value="";categoryLabel.hidden=options.length===1;
    const ranks=new Map(arranged.order.map((id,i)=>[id,i]));
    const sku=skuResult.status==="fulfilled"?skuResult.value:null,groups=sku?.rows??products.map(item=>({id:"listing:"+item.id,item}));
    const ids=row=>row.item?[row.item.id]:row.variants.map(v=>v.item.id),rank=row=>Math.min(...ids(row).map(id=>ranks.get(id)??Number.MAX_SAFE_INTEGER));
    groups.sort((a,b)=>rank(a)-rank(b));
    function buildChild(item,skuMeta){const card=catalogProductCard(item,shopSession?.role==="member",skuMeta);card.classList.add("storefront-item");cards.push({item,card});if(arranged.pins.includes(item.id)){const badge=node("span","店铺精选");badge.className="showcase-featured";card.prepend(badge);}return card;}
    const top=groups.map(row=>{if(row.item)return buildChild(row.item);const start=cards.length;
      const outer=sku.mod.renderSkuGroupCard({document,row,buildCard:buildChild,priceText:sellerPriceText});
      if(ids(row).some(id=>arranged.pins.includes(id))){const badge=node("span","含店铺精选");badge.className="showcase-featured";outer.prepend(badge);}
      containers.push({outer,children:cards.slice(start)});return outer;
    });
    if(!current())return;
    el("storefront-products").replaceChildren(...(top.length?top:[node("p","暂无已审核商品。")]));update();
  })().catch(()=>{if(current())el("storefront-products").replaceChildren(node("p","商品规格暂未读取，请刷新后重试。"));});
 }
 function drawStore(data,adm){
  if(storeRoute||!data?.gate||!Number.isInteger(data.gate.revision)){storeReady=false;ownStore=false;merchantProductSummary.replaceChildren();return;}
  const gate=data.gate,host=el("store-editor");storeReady=true;ownStore=!adm&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(data.mine?.id??"")&&typeof data.mine?.name==="string";
  el("store-title").textContent=adm?"独立店铺设置":"我的店铺";
  el("store-gate-status").textContent=typeof gate.minimum==="string"?"新店开通最低钱包余额："+gate.minimum+" SO（仅影响独立店铺；开通后持续满足本店当期门槛；不扣币、不锁仓）。":"管理员尚未设定开店门槛。";
  const key=JSON.stringify([adm,gate,data.mine]);if(host.storeKey===key)return;
  host.storeKey=key;host.replaceChildren();
  if(!adm&&ownStore){
    const url=new URL("./",location.href);url.searchParams.set("store",data.mine.id);
    const a=node("a","预览我的独立店铺");a.href=url.href;
    a.onclick=e=>{if(!ordinaryNavigation(e)||!validMemberNavigation())return;e.preventDefault();void switchStoreRoute(data.mine.id,"catalog");};
    const actions=node("div");actions.className="merchant-actions";
    const copy=button("复制店铺链接",async()=>{try{await navigator.clipboard.writeText(url.href);note("店铺链接已复制，游客也可浏览公开商品。");}catch{note("可打开店铺后复制浏览器地址。");}});
    const refresh=button("刷新经营数据",async()=>{await act("member_dashboard",[],d=>renderDashboard(d,false));if(shopSession?.role==="member"&&ownStore&&memberView==="store")await refreshFormalOrders(true);});
    if(data.mine.operating_status==="eligible")actions.append(a,copy,refresh);else actions.append(a,refresh);host.append(node("h3",data.mine.name),actions);
    const eligibility=node("div");eligibility.className="card";
    eligibility.append(node("h3","本店持续经营条件"));
    if(typeof data.mine.required_minimum==="string"){
      eligibility.append(node("p","本店开通时门槛："+data.mine.required_minimum+" SO（后续调整新店门槛不改变本店标准）。"));
      if(typeof data.mine.verified_balance==="string")eligibility.append(node("p","最近核验的 SO 钱包余额："+data.mine.verified_balance+" SO"));
      if(data.mine.operating_status==="paused_low_balance"){
        const msg=node("p","余额不足，独立店铺暂时停止对外展示。请自行补足 "+data.mine.shortfall+" SO，核验达标后自动恢复。会员商城的商品上架和交易仅按商品上架门槛执行，已有订单照常处理。");msg.className="status";eligibility.append(msg);
      }else if(data.mine.operating_status==="eligible")eligibility.append(node("p","本店余额达标，独立店铺正常开放。公共商城商品上架和交易按商品上架门槛独立核验。"));
      else eligibility.append(node("p","独立店铺正在等待有效余额核验；公共会员商城的商品上架和交易不受开店门槛影响。"));
    }else eligibility.append(node("p","原始开店门槛尚未确认，请联系管理员核验；不影响历史订单处理。"));
    host.append(eligibility,node("p","商品与库存、销售订单仍可照常管理；独立店铺达标后才展示商品，公共商城独立审核。"));const brandHost=node("div"),showcaseEditor=node("div");host.append(brandHost,showcaseEditor);const active=shopSession;queueVisibleRead(brandHost,"brand",()=>{if(shopSession===active)return mountOwnBrand(brandHost,data.mine.id,active)});queueVisibleRead(showcaseEditor,"showcase",()=>{if(shopSession===active)return mountOwnShowcase(showcaseEditor,data.mine.id,active)});
    return;
  }
  if(!adm&&typeof gate.minimum!=="string")return;
  const form=node("form"),label=node("label",adm?"新开店铺最低 SO 余额":"店铺名称");
  form.className="listing-form card";
  const input=node("input");input.id=adm?"store-minimum":"own-store-name";label.htmlFor=input.id;input.required=true;input.maxLength=adm?27:60;
  if(adm){input.inputMode="decimal";input.value=gate.minimum??"";}
  const b=node("button",adm?"保存新店门槛":"开通我的店铺");b.type="submit";
  form.append(label,input,b);host.append(form);
  form.onsubmit=event=>{
    event.preventDefault();const value=input.value.trim();
    if(!value)return;
    if(adm&&!/^(0|[1-9][0-9]{0,7})(\.[0-9]{1,18})?$/.test(value)){note("请输入有效的 SO 数量。");return;}
    if(!adm&&(/[\x00-\x1f\x7f]/.test(value)||[...value].length>60)){note("请输入不超过 60 字的店铺名称。");return;}
    if(!window.confirm(adm?"将新开店铺的持续经营门槛设为 "+value+" SO？已开的店铺仍遵守其原始门槛。":"开通独立店铺？只读核验钱包余额，不会转账。"))return;
    return withButton(b,()=>adm?act("store_policy_set",[value,gate.revision]):act("store_open",[value]));
  };
 }
 async function updateMerchantProducts(){
   const active=shopSession,rows=merchantRows;
   if(!ownStore||active?.role!=="member")return;
   try{const {merchantProductSummary:summary}=await import("./merchant-center-20261230.mjs?v=merchant-center-20261230");
   if(shopSession!==active||rows!==merchantRows||!ownStore)return;const data=summary(rows);const box=node("div");box.className="merchant-metrics";
   if(!data){merchantProductSummary.replaceChildren(node("p","商品数据暂未同步。"));return;}
   for(const [k,label] of [["all","我的商品"],["approved","已上架"],["pending","待审核"],["rejected","未通过"],["low","低库存（≤3）"]]){const c=node("div");c.className="merchant-metric";c.append(node("span",label),node("strong",String(data[k])));box.append(c);}
   merchantProductSummary.replaceChildren(node("h2","商品经营概览"),node("p","依据本次读取的本人商品（不含验收专用商品）。"),box);
   }catch{if(shopSession===active)merchantProductSummary.replaceChildren(node("p","商品经营数据暂未读取。"));}
  }
 function renderDashboard(view,adm){
  if(storeRoute){if(!adm&&Array.isArray(view?.listings?.mine))ownListingIds=new Set(view.listings.mine.map(x=>x.id));return;}
  if(!Array.isArray(view?.items)||!Array.isArray(view?.orders))throw Error("SHOP_UNAVAILABLE");
  const key=JSON.stringify([adm,view.items,view.orders,view.listings,view.store]);
  if(key===dashboardKey){if(adm&&adminView==="formal"||!adm&&(memberView==="orders"||ownStore&&["store","store-orders"].includes(memberView)))void refreshFormalOrders();note(adm?"后台已是最新状态。":"已加载你的商城和订单。");return;}
  if(adm){
   const host=el("draft-box"), oldForm=host.querySelector("form.product-form");
   const form=oldForm??draftForm();
   form.shopItems=view.items;
   if(!oldForm)host.append(form);
  }
  reconcile(el("items"),itemCards,adm?view.items:[],"sku",adm,item=>{
   const card=node("article");card.className="card";card.append(node("h3",item.title));
   card.append(node("p",adm?"可用库存："+item.available:item.in_stock?"有库存":"暂无库存"));
   if(adm){
    card.append(node("p","编号："+item.sku),node("p",item.is_active?"已上架":"未上架"));
    for(const delta of [1,-1])card.append(button(delta>0?"补货 +1":"减少 −1",()=>act("adjust",[item.sku,delta],null,item.sku+"|"+delta),delta<0&&!item.available,"sku:"+item.sku));
    const next=!item.is_active,label=next?"上架测试商品":"下架测试商品";
    card.append(button(label,()=>{if(window.confirm(next?"此操作只更新测试商品状态，正式会员商城不展示这批商品。继续？":"下架后停止接受新测试订单，不改变既有订单。继续？"))return act("product",[item.sku,item.title,next]);},next&&!item.available,"sku:"+item.sku));
   }
   else card.append(button("提交 1 件测试订单",()=>{if(window.confirm("提交 1 件测试订单？不收款、不发货。"))return act("place",[item.sku,1],null,item.sku);},!item.in_stock,"sku:"+item.sku));
   return card;
  });
  reconcile(el("orders"),orderCards,adm?view.orders:[],"id",adm,order=>{
   const card=node("article");card.className="card";card.append(node("h3",states[order.status]??order.status),node("p",order.sku+" × "+order.quantity),node("p","编号："+order.id.slice(0,8)));
   if(adm&&["placed","preparing"].includes(order.status)){
    const next=order.status==="placed"?"preparing":"fulfilled";
    card.append(button(next==="preparing"?"开始处理":"完成订单",()=>act("advance",[order.id,next]),false,"order:"+order.id),
      button("取消并返还库存",()=>{if(window.confirm("取消这笔测试订单并返还库存？"))return act("advance",[order.id,"cancelled"]);},false,"order:"+order.id));
   }
   return card;
  },"暂无测试订单。");
  renderListings(view.listings,adm,!adm&&typeof view.store?.mine?.name==="string"?view.store.mine.name:"");
  drawStore(view.store,adm);
  if(!adm&&ownStore)void updateMerchantProducts();
  dashboardKey=key;
  showCurrentView();if(!adm){void mountPrivatePilot();void ensureFavorites();}if(adm&&adminView==="formal"||!adm&&(memberView==="orders"||ownStore&&["store","store-orders"].includes(memberView)))void refreshFormalOrders();
  note(adm?"已打开商城后台。":memberView==="store"?"在这里管理自己的店铺和商品。":memberView==="orders"?"这里展示你的购买和销售订单。":"已加载商城在售商品。");
 }
 // Formal orders use the established shop session. No transaction request is generated.
 const formalStates={awaiting_payment:"待付款",paid:"付款已核验",late_payment_review:"超时付款待处理",shipped:"已发货",received:"已收货",disputed:"售后争议处理中",refund_requested:"退款待处理",settled:"已结算",settled_disputed:"已结算，争议待处理",refunded:"已退款",cancelled:"已取消（请勿付款）"};
 const formalErrors={ORDER_CANCELLED:"订单已取消，请勿付款；如已转账，请提交交易哈希。",PAYMENT_WINDOW_ENDED:"付款期限已结束；如果已付款，请提交交易哈希供核验，不要重复转账。",ORDER_UNAVAILABLE:"订单或报价已变化，请刷新。",SESSION_REQUIRED:"登录已过期，请重新进入商城。",PAYOUT_UNAVAILABLE:"该订单当前不能发放，请核对状态。",READ_DENIED:"暂无权限或暂时不能读取。"};
 const rawFmt=v=>{const s=String(v);if(!/^[0-9]{1,78}$/.test(s))throw Error("INVALID_AMOUNT"); const n=BigInt(s),f=(n%10n**18n).toString().padStart(18,"0").replace(/0+$/,"");return (n/10n**18n).toString()+(f?"."+f:"");};
 let generalOrderStop,generalOrderIdentity;
 function formalClear(){formalSerial++;generalOrderStop?.();generalOrderStop=undefined;generalOrderIdentity=undefined;el("formal-order-list").replaceChildren();el("formal-order-status").textContent="";el("formal-orders").hidden=true;}
 async function formalCall(op,args={},role="member"){
  const active=shopSession,start=version,selected=wallets?.current();
  if(!active||active.role!==role||active.expiresAt<=Date.now()||!selected)throw Error("SESSION_REQUIRED");
  await checkHandoffWallet(start,selected,active.address);
  const response=await fetch(config.endpoint+"/functions/v1/wallet-mall-orders",{method:"POST",headers:{"Content-Type":"application/json",apikey:config.publishableKey,"x-siduo-shop-session":active.token},body:JSON.stringify({op,...args}),cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(20000)});
  const body=await response.json();await checkHandoffWallet(start,selected,active.address);
  if(shopSession!==active||version!==start)throw Error("STALE");
  if(!response.ok)throw Error(body.error??body.state??"UNAVAILABLE");return body;
 }
 function formalMessage(host,error){if(error.message!=="STALE")host.textContent=formalErrors[error.message]??"操作未完成，请核对当前订单状态后重试。";}
 function formalCopy(host,label,value){const row=node("p"),text=node("code",value);row.append(node("strong",label+"："),text,button("复制",async()=>{try{await navigator.clipboard.writeText(value);note("已复制 "+label);}catch{note("请长按或选中文本复制。");}}));host.append(row);}
 function formalHashForm(host,label,fn){const form=node("form"),input=node("input"),status=node("p"),submit=node("button",label);form.className="listing-form";input.placeholder="0x… 交易哈希";input.autocomplete="off";input.maxLength=66;submit.type="submit";form.append(node("label","链上交易哈希"),input,submit,status);form.onsubmit=e=>{e.preventDefault();const hash=input.value.trim().toLowerCase();if(!/^0x[a-f0-9]{64}$/.test(hash)){status.textContent="请输入完整交易哈希。";return;}void withButton(submit,async()=>{try{const result=await fn(hash);if(!result.recorded){const labels={pending:"链上交易待确认",mismatch:"金额、币种或地址不匹配",reverted:"交易失败",unavailable:"暂时无法核验",outside_order_window:"不在本订单时间范围内"};status.textContent="核验："+(labels[result.state]??"待确认")+"；请核对网络、金额和收付款地址，不要重复转账。";return;}await refreshFormalOrders();}catch(err){formalMessage(status,err);}});};host.append(form);}
 function formalManualInfo(host,d,payout=false){if(d?.chain!==56||d.decimals!==18||!["USDT","USDC"].includes(d.asset)||!/^0x[a-f0-9]{40}$/.test(d.receiver??"")||!/^0x[a-f0-9]{40}$/.test(d.token??""))throw Error("INVALID_ROUTE");host.replaceChildren(node("p","请使用 BNB Smart Chain（主网），在自己的钱包内核对后手动转账。页面不会发起转账或授权。"));formalCopy(host,"收款地址",d.receiver);formalCopy(host,"金额",rawFmt(d.total));formalCopy(host,"资产合约地址",d.token);if(payout&&d.payer)formalCopy(host,"指定付款钱包",d.payer);if(!payout)host.append(node("p","支付截止："+new Date(Number(d.expires)*1000).toLocaleString("zh-CN")));host.append(node("p","如已经转账，请只提交交易哈希，切勿重复付款。"));}
 function formalAction(card,label,body,role,confirmation){card.append(button(label,async()=>{if(confirmation&&!window.confirm(confirmation))return;try{await formalCall(body.op,Object.fromEntries(Object.entries(body).filter(([k])=>k!=="op")),role);await refreshFormalOrders();}catch(e){formalMessage(el("formal-order-status"),e);}}));}
 function formalOrderCard(o,role){
  const digital=o.fulfillment==="digital",status=digital&&["shipped","received"].includes(o.state)?(o.state==="shipped"?"已交付线上服务":"已确认服务完成"):(formalStates[o.state]??"待核验");
  const c=node("article");c.className="card listing-details";c.append(node("h3",status),node("p","订单号："+o.id.slice(0,8)),node("p","订单金额："+rawFmt(o.total)+" "+o.asset+" · 数量："+o.units),node("p","平台费："+rawFmt(o.fee)+" "+o.asset+"（卖家承担）"),node("p","卖家净额："+rawFmt(o.seller_net)+" "+o.asset));
  if(o.fulfillment)c.append(node("p",digital?"交付方式：线上服务（无物流）":"交付方式：实体商品（物流）"));
  if(o.tracking)c.append(node("p",(o.fulfillment==="physical"?"物流单号：":"原交付记录：")+o.tracking));
  for(const [label,hash] of [["查看链上付款",o.payment_hash],["查看结算／退款交易",o.payout_hash]])if(/^0x[a-f0-9]{64}$/.test(hash??"")){const a=node("a",label);a.href="https://bscscan.com/tx/"+hash;a.target="_blank";a.rel="noreferrer noopener";c.append(a,node("p",""));}
  if(role==="member"&&o.relation==="buyer"){
   if(o.state==="awaiting_payment"){
    const info=node("div");c.append(button("查看付款资料",async()=>{try{const r=await formalCall("payment_info",{order:o.id});formalManualInfo(info,r.data);}catch(e){formalMessage(info,e);}}),info);
    formalHashForm(c,"核验已付款交易",hash=>formalCall("record_payment",{order:o.id,hash}));
    formalAction(c,"取消未付款订单",{op:"cancel",order:o.id},role,"确认取消订单并停止付款？如已经转账，请先核验付款；取消后仍可提交付款证明申请退款。");
   }
   if(o.state==="cancelled"){c.append(node("p","订单已取消，请勿转账；若此前已付款，可提交交易哈希，核验后进入退款审核。"));formalHashForm(c,"核验此前付款",hash=>formalCall("record_payment",{order:o.id,hash}));}
   if(["paid","late_payment_review"].includes(o.state))formalAction(c,"申请退款",{op:"refund",order:o.id},role,"确认申请退款？需要管理员核对后处理，不会自动转账。");
   if(o.state==="shipped")formalAction(c,digital?"确认服务完成":"确认收货",{op:"receive",order:o.id},role,digital?"确认线上服务已实际完成？":"确认已实际收到商品？");
   if(["shipped","received"].includes(o.state))formalAction(c,"申请售后",{op:"dispute",order:o.id},role,"提交争议，未完成结算将暂停。");
  }
  if(role==="member"&&o.relation==="seller"&&o.state==="paid"){
   if(digital)formalAction(c,"登记线上服务交付",{op:"deliver",order:o.id},role,"确认线上服务已实际交付？无需填写物流单号。");
   else {const input=node("input"),send=node("button","登记发货");input.placeholder="物流单号";input.maxLength=120;c.append(input,send);
   send.onclick=()=>withButton(send,async()=>{if(!input.value.trim())return;if(!window.confirm("确认实际发货并登记物流单号？"))return;try{await formalCall("ship",{order:o.id,tracking:input.value.trim()});await refreshFormalOrders();}catch(e){formalMessage(el("formal-order-status"),e);}});}
  }
  if(role==="admin"&&shopScope?.assets===true){
   const kind=o.state==="received"?"settlement":o.state==="refund_requested"?"refund":null;
   if(kind){const info=node("div");c.append(button(kind==="settlement"?"查看结算资料":"查看退款资料",async()=>{try{const r=await formalCall("prepare_payout",{order:o.id,kind},"admin");formalManualInfo(info,r.data,true);}catch(e){formalMessage(info,e);}}),info);formalHashForm(c,"核验已完成链上发放",hash=>formalCall("record_payout",{order:o.id,hash},"admin"));}
   else if(o.state==="disputed"&&o.payout_kind==="settlement")formalHashForm(c,"仅核对已经发出的结算交易",hash=>formalCall("record_payout",{order:o.id,hash},"admin"));
  }
  return c;
 }
 async function refreshFormalOrders(force=false){
  const active=shopSession,selected=wallets?.current(),host=el("formal-order-list"),status=el("formal-order-status");if(!active||!selected||!dashboardKey||storeRoute)return;
  const sellerOnly=active.role==="member"&&ownStore&&["store","store-orders"].includes(memberView),overviewOnly=sellerOnly&&memberView==="store";
   const identity=active.role+":"+active.address+":"+(sellerOnly?(overviewOnly?"merchant-overview":"merchant-orders"):"general");if(!force&&identity===generalOrderIdentity&&generalOrderStop)return;
  const serial=++formalSerial;generalOrderIdentity=identity;generalOrderStop?.();generalOrderStop=undefined;host.replaceChildren();status.textContent="正在读取订单…";
  try{const mod=await import("./shop-merchant-aftersale-20261230.mjs?v=payment-readiness-20270102-2136");if(serial!==formalSerial||shopSession!==active||wallets.current()!==selected)return;
   const orders=node("div"),legacy=node("details"),legacyBody=node("div");legacy.append(node("summary","历史旧版订单（仅查询）"),legacyBody);host.replaceChildren(orders,...(sellerOnly?[]:[legacy]));status.textContent="";
   generalOrderStop=mod.mountGeneralOrders({host:orders,getSession:()=>serial===formalSerial&&wallets.current()===selected?shopSession:null,provider:selected,publishableKey:config.publishableKey,sellerOnly,overviewOnly});
    if(sellerOnly)return;
   try{const r=await formalCall(active.role==="admin"?"admin_list":"member_list",{},active.role);if(serial!==formalSerial||shopSession!==active)return;legacyBody.replaceChildren(...(Array.isArray(r.orders)&&r.orders.length?r.orders.map(o=>{const c=node("section");c.className="card";c.append(node("h4","历史订单 "+String(o.id??"").slice(0,8)),node("p",formalStates[o.state]??"待核验"));return c}) : [node("p","暂无历史旧版订单。")]));}catch{legacyBody.textContent="历史订单暂未读取；原记录保留。";}
  }catch(e){if(serial===formalSerial){generalOrderIdentity=undefined;status.textContent="正式订单暂未读取，请刷新。";}}
 }
 function attachOffer(card,item){
   const host=node("div"),active=shopSession,selected=wallets?.current();const open=button("查看购买报价",async()=>{
    try{if(!active||shopSession!==active||!selected||wallets.current()!==selected||!card.isConnected)return;const mod=await import("./shop-merchant-aftersale-20261230.mjs?v=payment-readiness-20270102-2136");
     await mod.mountGeneralOffer({host,getSession:()=>shopSession===active&&wallets.current()===selected&&card.isConnected?shopSession:null,item,provider:selected,publishableKey:config.publishableKey,onCreated:async()=>{if(shopSession!==active)return;if(storeRoute){await switchStoreRoute(null,"orders");}else{memberView="orders";showCurrentView();await refreshFormalOrders(true);}note("订单已创建，请核对订单信息。");el("formal-order-heading").scrollIntoView({block:"start"});}});
    }catch(e){host.textContent=String(e?.message??"报价暂不可用。");}
   });card.append(open,node("p","消费积分仅用于选择性抵扣，无积分也可用钱包全额支付。"),host);
 }
 el("formal-refresh").onclick=()=>void refreshFormalOrders(true);

 // Closed SO currency draft component, no payment enablement.
// Mounted only by the existing authenticated admin dashboard; never stores wallet keys.
const ITEMS=['SO','USDT','USDC'];
function parsePercent(value,positive=false){if(typeof value!=='string'||! /^(0|[1-9][0-9]?)(\.[0-9]{1,2})?$/.test(value))throw Error('请输入0至99.99之间的百分比');const[a,b='']=value.split('.'),v=Number(a)*100+Number(b.padEnd(2,'0'));if(v>9999||positive&&v===0)throw Error('SO兑出费率必须大于0');return v}
const fmt=v=>v===null?'':String(v/100);
function makeCurrencySettings({document,settings,listingId=null,call,confirm,uuid,refresh,listingOnly=false,globalTermsForm=null}){
 if(!settings?.draft_only||settings.payment_enabled!==false||!Number.isSafeInteger(settings.mall?.revision)||!Number.isSafeInteger(settings.so_outbound?.revision))throw Error('设置草稿不可用');
 const node=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x};const root=node('section');root.className=listingOnly?'card listing-form':'fee-config-grid';if(listingOnly)root.append(node('h3','商品交易币种'),node('p','商品默认继承全局币种；限制仅影响本商品的新订单。'));if(listingOnly&&!listingId)throw Error('缺少商品编号');
 const form=node('form'),checks={};form.className='listing-form fee-config-group fee-config-so';form.append(node('h3','SO 商城手续费'),node('p','从卖家成交款扣除；0% 表示平台免手续费。'));const currencies=node('fieldset');currencies.className='fee-config-currencies';currencies.append(node('legend','商城允许交易币种'));for(const asset of ITEMS){const label=node('label',asset),input=node('input');input.type='checkbox';input.checked=settings.mall.assets.includes(asset);label.prepend(input);currencies.append(label);checks[asset]=input}form.append(currencies);
 const fee=node('input');fee.inputMode='decimal';fee.placeholder='0 表示免手续费';fee.value=fmt(settings.mall.so_fee_bps);const feeLabel=node('label','SO 手续费（%）');feeLabel.append(fee);const save=node('button','保存币种及 SO 费率');save.type='submit';form.append(feeLabel,save);if(!listingOnly){root.append(form);if(globalTermsForm)root.append(globalTermsForm);}
 const ef=node('form'),out=node('input');ef.className='listing-form fee-config-group fee-config-outbound';ef.append(node('h3','SO 兑出手续费'),node('p','与商城购物手续费独立。'));out.inputMode='decimal';out.placeholder='大于0';out.value=fmt(settings.so_outbound.fee_bps);const label=node('label','兑出其他币种费率（%）');label.append(out);const es=node('button','保存兑出费率');es.type='submit';ef.append(label,node('p','按实际到账币种扣费；下单前显示应到账、手续费、实到账。'),es);if(!listingOnly)root.append(ef);
 const submit=(form,button,build,msg)=>{
  let last=null,requestId=null,blocked=false;
  const localStatus=node('p');localStatus.className='fee-config-feedback';localStatus.setAttribute('role','status');form.append(localStatus);
  form.onsubmit=async ev=>{
   ev.preventDefault();if(button.disabled||blocked)return;
   let confirmed=false,controls=[];
   try{
    const data=build();if(!confirm(msg))return;const key=JSON.stringify(data);if(key!==last){requestId=uuid();last=key}
    controls=[...form.querySelectorAll('input')].map(i=>[i,i.disabled]);for(const [i] of controls)i.disabled=true;
    button.disabled=true;localStatus.textContent='正在保存本项…';
    const r=await call({op:'currency_draft_save',...data,request:requestId});if(!['saved_draft_only','already_recorded'].includes(r?.state))throw Error('保存未确认');confirmed=true;
    if(data.kind==='listing'){localStatus.textContent='商品配置已保存。';await refresh();return}
    const latest=(await call({op:'currency_draft_read',listing:null})).result;
    if(!latest?.draft_only||latest.payment_enabled!==false)throw Error('READBACK');
    const current=data.kind==='mall'?latest.mall:latest.so_outbound;
    const actualFee=data.kind==='mall'?current?.so_fee_bps:current?.fee_bps;
    const sameAssets=data.kind!=='mall'||Array.isArray(current?.assets)&&ITEMS.every(a=>current.assets.includes(a)===data.assets.includes(a));
    if(!Number.isSafeInteger(current?.revision)||current.revision<data.expected||actualFee!==data.fee_bps||!sameAssets)throw Error('READBACK');
    if(data.kind==='mall'){settings.mall=current;fee.value=fmt(current.so_fee_bps);for(const a of ITEMS)checks[a].checked=current.assets.includes(a)}
    else{settings.so_outbound=current;out.value=fmt(current.fee_bps)}
    last=requestId=null;localStatus.textContent='本项已保存并核验，其他设置保持不变。';
   }catch(e){
    if(confirmed){blocked=true;localStatus.textContent='本项保存已确认，但未能核验最新配置。请先保存其他栏，再刷新配置。'}
    else localStatus.textContent=String(e.message||'保存失败');
   }finally{for(const [i,b] of controls)i.disabled=b;button.disabled=blocked}
  };
 };
 submit(form,save,()=>{const assets=ITEMS.filter(a=>checks[a].checked);if(!assets.length)throw Error('至少选择一种交易币');return{kind:'mall',expected:settings.mall.revision,listing:null,assets,fee_bps:parsePercent(fee.value.trim())}},'确认保存商城允许币种及 SO 费率？新订单将按保存后的设置报价，已有订单不变。不会切换支付开关。');
 submit(ef,es,()=>({kind:'exchange',expected:settings.so_outbound.revision,listing:null,assets:null,fee_bps:parsePercent(out.value.trim(),true)}),'确认保存 SO 兑出费率？按实际到账币种扣费，已有订单不变；不改变商城交易费率或支付开关。');
 if(listingId){const lf=node('form'),inherit=node('input');inherit.type='checkbox';inherit.checked=settings.listing?.assets==null;const il=node('label','继承全局币种设置');il.prepend(inherit);lf.append(node('h3','个别商品币种'),il);const lc={};for(const asset of ITEMS.filter(a=>settings.mall.assets.includes(a))){const l=node('label',asset),i=node('input');i.type='checkbox';i.checked=(settings.listing?.assets??settings.mall.assets).includes(asset);l.prepend(i);lf.append(l);lc[asset]=i}const ls=node('button','保存商品限制草稿');ls.type='submit';lf.append(ls);const sync=()=>Object.values(lc).forEach(i=>i.disabled=inherit.checked);inherit.onchange=sync;sync();root.append(lf);submit(lf,ls,()=>{const assets=inherit.checked?null:Object.keys(lc).filter(a=>lc[a].checked);if(assets?.length===0)throw Error('至少选择一种币种或继承');return{kind:'listing',expected:settings.listing?.revision??0,listing:listingId,assets,fee_bps:null}},'仅修改商品允许币种草稿，旧订单不变。')};
 return root;
}

// Isolated, closed admin integration. Existing config stays usable when draft API is absent.
async function mountCurrencyDraft({document,host,closed,allowed,call,confirm,uuid,refresh,listingId=null,globalTermsForm=null}) {
  if(closed!==true||!allowed())return 'not_available';
  const panel=document.createElement('section');
  const status=document.createElement('p');status.setAttribute('role','status');
  status.textContent='正在读取交易币种与费率…';
  panel.append(status);host.append(panel);
  const guard=()=>closed===true&&allowed()&&host.contains(panel);
  try{
    const response=await call({op:'currency_draft_read',listing:listingId});
    if(!guard()) {panel.remove();return 'stale'}
    const assertAvailable=()=>{if(!guard())throw Error('登录或配置已变化，请刷新。')};
    const component=makeCurrencySettings({document,settings:response.result,listingId,listingOnly:listingId!==null,globalTermsForm,
      call:async body=>{assertAvailable();const result=await call(body);assertAvailable();return result;},
      confirm:msg=>guard()&&confirm(msg),
      uuid,
      refresh:async()=>{if(guard())await refresh();}
    });
    panel.replaceChildren(component);return 'loaded';
  }catch{
    if(!guard()){panel.remove();return 'stale'}
    status.textContent='SO 费率及交易币种暂未读取；其他设置不受影响，请刷新配置。';
    return 'unavailable';
  }
}

 // Configuration only: draft writes never open routes or enable payment.
 function clearFormalConfig(){configSerial++;el("formal-config-list").replaceChildren();el("formal-config-status").textContent="";el("formal-config").hidden=true;}
 const configErrorLabels={SUPER_ADMIN_REQUIRED:"只有超级管理员可以配置正式商城。",super_admin_required:"只有超级管理员可以配置正式商城。",pause_required:"请先暂停正式收款后再调整配置草稿。",listing_changed:"商品已更新或下架，请刷新后重试。",seller_ineligible:"店铺或卖家资格已变化，请先核对。",seller_fulfillment_mismatch:"交付方式必须与卖家审核通过的商品类型一致。",seller_price_mismatch:"售价必须与会员已审核的报价一致，请刷新或请会员重新定价。",conflict:"配置已被其他操作更新，请刷新后重试。",use_separate_custody:"请填写商城专用收款钱包，不要与 SO 兑换收款钱包相同。",invalid:"请检查价格、费率、库存和收款钱包。",SESSION_REQUIRED:"商城登录已过期，请重新登录。"};
 function configError(e){return ({use_global_settings:"请刷新，使用统一平台设置。",seller_ineligible:"只能调整自己的有效商品库存。",SELLER_STOCK_REQUIRED:"请先让卖家填写库存。"})[e.message]??configErrorLabels[e.message]??"暂未确认保存结果，请刷新配置核对。";}
 function sellerStockForm(item){
   const form=node("form"),label=node("label","当前可售数量（不含已预留订单）"),input=node("input"),load=node("button","读取最新库存"),save=node("button","保存可售库存"),status=node("p");
   form.className="listing-form card";load.type="button";save.type="submit";input.type="number";input.min="0";input.max="100000";input.step="1";input.inputMode="numeric";input.required=true;input.disabled=true;save.disabled=true;save.shopBlocked=true;label.append(input);
   form.append(node("h4","库存管理（卖家）"),node("p","补货或减少可售数量，不需要重新审核商品，不影响已预留或历史订单。"),load,label,save,status);
   let snapshot=null,last=null,requestId=null;
   async function read(){input.disabled=save.disabled=true;save.shopBlocked=true;status.textContent="读取库存…";try{const data=(await configCall({op:"seller_stock_read",listing:item.id},"member")).result;
     if(data?.listing!==item.id||!Number.isSafeInteger(data.stock_revision)||(data.quantity!==null&&!Number.isInteger(data.quantity)))throw Error("UNAVAILABLE");
     snapshot=data;input.value=data.configured?String(data.quantity):"";input.disabled=save.disabled=false;save.shopBlocked=false;status.textContent=data.configured?"最新库存："+data.quantity:"尚未由卖家设置库存，请填写实际可售数量。";
   }catch(e){snapshot=null;status.textContent=configError(e);}}
   load.onclick=()=>withButton(load,read);
   form.onsubmit=async ev=>{ev.preventDefault();if(!snapshot)return;const v=input.value.trim();if(!/^(0|[1-9][0-9]{0,5})$/.test(v)||Number(v)>100000){status.textContent="请填写 0 至 100000 的整数。";return;}
     const body={op:"seller_stock_save",listing:item.id,expected:snapshot.stock_revision,expected_qty:snapshot.quantity,quantity:Number(v)},key=JSON.stringify(body);
     if(key!==last){last=key;requestId=crypto.randomUUID();}
     await withButton(save,async()=>{try{const result=await configCall({...body,request:requestId},"member");if(!["saved_stock","already_recorded"].includes(result.state))throw Error("UNAVAILABLE");last=requestId=null;await read();status.textContent="库存已保存。 "+status.textContent;}catch(e){status.textContent=configError(e);if(e.message==="conflict"){snapshot=null;save.disabled=true;save.shopBlocked=true;}}});
   };
   return form;
 }
 async function configCall(body,role="admin"){
  const active=shopSession,start=version,selected=wallets?.current();
  if(!active||active.role!==role||active.expiresAt<=Date.now()||!selected)throw Error("SESSION_REQUIRED");
  await checkHandoffWallet(start,selected,active.address);
  const r=await fetch(config.endpoint+"/functions/v1/wallet-mall-config",{method:"POST",headers:{"Content-Type":"application/json",apikey:config.publishableKey,"x-siduo-shop-session":active.token},body:JSON.stringify(body),cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(20000)});
  const data=await r.json();await checkHandoffWallet(start,selected,active.address);
  if(shopSession!==active||version!==start)throw Error("STALE");
  if(!r.ok)throw Error(data.error??"UNAVAILABLE");
  return data;
 }
 function configRaw(s){
  if(!/^(0|[1-9][0-9]{0,6})(\.[0-9]{1,18})?$/.test(s))throw Error("invalid");
  const [whole,frac=""]=s.split("."),n=BigInt(whole)*10n**18n+BigInt(frac.padEnd(18,"0")||"0");
  if(n<=0n||n>1000000n*10n**18n)throw Error("invalid");return n.toString();
 }
 function feeRaw(s){
  if(!/^(0|[1-9][0-9]?)(\.[0-9]{1,2})?$/.test(s))throw Error("invalid");
  const [whole,frac=""]=s.split("."),n=Number(whole)*100+Number(frac.padEnd(2,"0"));
  if(n>9999)throw Error("invalid");return n;
 }
 function configField(label,placeholder,value,max){
  const group=node("label",label),input=node("input");input.placeholder=placeholder;input.value=value??"";input.maxLength=max;input.required=true;group.append(input);return{group,input};
 }
 function globalConfigForm(g,closed){
  const form=node("form"),status=node("p"),save=node("button","保存 USDT / USDC 费率及收款钱包");
  form.className="listing-form fee-config-group fee-config-stable";save.type="submit";
  const fee=configField("USDT / USDC 手续费（%）","例如 5",g.revision>0?String(g.fee_bps/100):"",5),wallet=configField("BNB Chain 商城统一收款钱包","0x…",g.recipient??"",42);
  fee.input.inputMode="decimal";wallet.input.autocomplete="off";wallet.input.spellcheck=false;
  fee.input.disabled=wallet.input.disabled=save.disabled=!closed;
  form.append(node("h3","USDT / USDC 商城手续费"),node("p","两种币共用费率，从卖家成交款扣除。"),fee.group,wallet.group,save,status);
  let expected=g.revision,requestId=null,last=null;
  status.className="fee-config-feedback";status.setAttribute("role","status");
  form.onsubmit=async ev=>{ev.preventDefault();if(!closed||save.disabled||save.shopBlocked)return;let data;try{const recipient=wallet.input.value.trim().toLowerCase();if(!/^0x[a-f0-9]{40}$/.test(recipient)||recipient==="0x"+"0".repeat(40))throw Error("invalid");data={op:"global_save",expected,fee_bps:feeRaw(fee.input.value.trim()),recipient};}catch(e){status.textContent=configError(e);return;}
   if(!window.confirm("确认保存 USDT / USDC 共用费率和商城收款钱包？新订单将按保存后的设置报价，已有订单不变；不会切换支付开关。"))return;
   const key=JSON.stringify(data);if(key!==last){last=key;requestId=crypto.randomUUID();}
   await withButton(save,async()=>{let confirmed=false;fee.input.disabled=wallet.input.disabled=true;status.textContent="正在保存本项…";try{const r=await configCall({...data,request:requestId});if(!["saved_draft","already_recorded"].includes(r.state))throw Error("UNAVAILABLE");confirmed=true;
    const response=(await configCall({op:"read"})).result,current=response?.global_terms;
    if(response?.payment_enabled!==false||!Number.isSafeInteger(current?.revision)||current.revision<expected||current.fee_bps!==data.fee_bps||current.recipient!==data.recipient)throw Error("READBACK");
    expected=current.revision;last=requestId=null;fee.input.value=String(current.fee_bps/100);wallet.input.value=current.recipient;status.textContent="本项已保存并核验，其他设置保持不变。";
   }catch(e){if(confirmed){save.shopBlocked=true;status.textContent="本项保存已确认，但未能核验最新配置。请先保存其他栏，再刷新配置。";}else status.textContent=configError(e);}finally{fee.input.disabled=wallet.input.disabled=false;}});
  };
  return form;
 }
 // Independent reward ratio configuration; does not change payment or fee settings.
 async function mountRatioPolicy({host,guard,call,confirm,uuid}){
  const wrap=node("section");wrap.className="card listing-form";const info=node("p","正在读取消费积分抵扣规则…");wrap.append(node("h2","消费积分最高抵扣比例"),node("p","仅适用于选择 SO 支付且商家已同意的订单；积分余额、平台补贴资金和原订单不变。0% 代表新单不可抵扣；100% 仍须保留实际钱包付款。"),info);host.append(wrap);
  const live=()=>guard()&&host.contains(wrap);
  let state=null,request=null,key=null;
  const read=async()=>{const r=(await call({op:"ratio_read"})).result;
   if(!live())throw Error("STALE");
   if(!Number.isSafeInteger(r?.revision)||r.revision<1||!(r.ratioBps===null||Number.isInteger(r.ratioBps)&&r.ratioBps>=0&&r.ratioBps<=10000))throw Error("UNAVAILABLE");
   state=r;return r;
  };
  try{await read()}catch{info.textContent="比例设置暂未读取；其他配置不受影响。";return}
  const form=node("form"),label=node("label","最高抵扣比例（%）"),input=node("input"),save=node("button","保存最高抵扣比例"),load=node("button","刷新本项");
  input.inputMode="decimal";input.placeholder="例如 20";input.maxLength=6;input.required=true;save.type="submit";load.type="button";label.append(input);form.append(label,save,load);wrap.append(form);
  const show=()=>{input.value=state.ratioBps===null?"":String(state.ratioBps/100);info.textContent=state.ratioBps===null?"尚未设置百分比，原有每笔100 SO、余额及预算上限保留。":"当前生效："+state.ratioBps/100+"%（仅新订单）";};show();
  load.onclick=async()=>{if(!live())return;save.disabled=true;try{await read();request=key=null;show();save.shopBlocked=false;}catch{info.textContent="暂未核验最新比例。"}finally{save.disabled=Boolean(save.shopBlocked)}};
  form.onsubmit=async ev=>{ev.preventDefault();if(!live()||save.disabled)return;
   const value=input.value.trim();if(!/^(?:0|[1-9][0-9]?|100)(?:[.][0-9]{1,2})?$/.test(value)){info.textContent="请输入0至100的百分比（最多两位小数）。";return}
   const [whole,frac=""]=value.split("."),bps=Number(whole)*100+Number(frac.padEnd(2,"0"));if(!Number.isInteger(bps)||bps<0||bps>10000){info.textContent="请输入0至100的百分比。";return}
   if(!confirm("确认将新订单最高抵扣比例设为 "+bps/100+"%？已创建订单金额、资金预算和其他费率不变。"))return;
   const id=JSON.stringify([state.revision,bps]);if(id!==key){key=id;request=uuid();}
   save.disabled=load.disabled=input.disabled=true;info.textContent="正在保存本项…";let confirmed=false;
   try{const r=await call({op:"ratio_save",request,expected:state.revision,ratio_bps:bps});if(!live())return;if(!["saved","already_recorded"].includes(r.state))throw Error("UNAVAILABLE");confirmed=true;
    await read();if(state.ratioBps!==bps)throw Error("READBACK");request=key=null;show();info.textContent="本项已保存并核验："+bps/100+"%；已创建订单不变。";
   }catch(e){info.textContent=confirmed?"保存已确认，请刷新本项核验。":e.message==="revision_changed"?"配置已变化，请刷新本项后重试。":"暂未确认保存，请刷新核对。";if(confirmed||e.message==="revision_changed")save.shopBlocked=true;}
   finally{load.disabled=input.disabled=false;save.disabled=Boolean(save.shopBlocked);}
  };
 }
 async function refreshFormalConfig(){
  const s=shopSession,serial=++configSerial,host=el("formal-config-list"),status=el("formal-config-status");
  if(!s||s.role!=="admin"||!dashboardKey)return;
  status.textContent="正在读取配置草稿…";
  try{
   const r=(await configCall({op:"read"})).result;
   if(serial!==configSerial||shopSession!==s)return;
   if(!r||!Array.isArray(r.listings)||typeof r.payment_enabled!=="boolean"||!Number.isInteger(r.global_terms?.revision))throw Error("UNAVAILABLE");
   const closed=!r.payment_enabled;
   el("formal-config-safety").textContent=closed?"在此维护商城交易币种与各类费率。配置不执行资金交易；实际支付以正式支付通道状态为准。商品价格及库存由卖家管理。":"配置编辑已锁定；请由审核流程处理暂停。";
   const rows=r.listings.map(item=>{
     const card=node("article");card.className="card listing-details";card.append(node("h2",item.title),node("p","已审核上架 · 卖家尾号 "+item.seller_tail+" · 商品版本 "+item.revision));
     card.append(node("p",sellerPriceText(item)),node("p",sellerDeliveryText(item)),node("p",Number.isInteger(item.seller_stock)?"卖家可售库存："+item.seller_stock:"等待卖家设置库存"),node("p",r.global_terms.revision>0?"默认继承统一平台配置":"等待超级管理员设置统一平台配置"));if(closed&&shopScope?.super_admin===true){const launch=node("button","设置本商品交易币种"),controls=node("div");launch.type="button";launch.onclick=async()=>{launch.disabled=true;const state=await mountCurrencyDraft({document,host:controls,closed,listingId:item.id,allowed:()=>serial===configSerial&&shopSession===s&&shopScope?.super_admin===true&&host.contains(card),call:body=>configCall(body),confirm:msg=>window.confirm(msg),uuid:()=>crypto.randomUUID(),refresh:refreshFormalConfig});if(state!=="loaded"){controls.replaceChildren();launch.disabled=false;launch.textContent="重新读取商品币种";}};card.append(launch,controls);}return card;
   });const feePanel=node("section");feePanel.className="card fee-config-panel";feePanel.append(node("h2","交易币种与手续费"),node("p","新订单按已保存的费率执行；已有订单保持原约定。每项独立保存，仅更新本项；其他栏输入保持不变。链上网络费由钱包显示，另计。"));const feeHost=node("div"),stableForm=globalConfigForm(r.global_terms,closed);feeHost.append(stableForm);feePanel.append(feeHost);const ratioHost=node("div");const productHeading=node("h2","商品配置");host.replaceChildren(feePanel,ratioHost,productHeading,...(rows.length?rows:[node("p","暂无已审核并符合开店条件的商品。")]));status.textContent="";
   if(shopScope?.super_admin===true)void mountRatioPolicy({host:ratioHost,guard:()=>serial===configSerial&&shopSession===s&&shopScope?.super_admin===true&&Boolean(dashboardKey),call:body=>configCall(body),confirm:msg=>window.confirm(msg),uuid:()=>crypto.randomUUID()});
   void mountCurrencyDraft({document,host:feeHost,globalTermsForm:stableForm,closed,allowed:()=>serial===configSerial&&shopSession===s&&shopScope?.super_admin===true&&Boolean(dashboardKey),call:body=>configCall(body),confirm:msg=>window.confirm(msg),uuid:()=>crypto.randomUUID(),refresh:refreshFormalConfig});
  }catch(e){if(serial===configSerial&&shopSession===s){host.replaceChildren();status.textContent=configError(e);}}
 }
 el("formal-config-refresh").onclick=()=>void refreshFormalConfig();

 let navigationBusy=false;
 function ordinaryNavigation(e){return e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey;}
 function validMemberNavigation(){return !adminMode&&shopSession?.role==="member"&&shopSession.expiresAt>Date.now()&&Boolean(wallets?.current());}
 async function switchStoreRoute(next,view="catalog"){
  if(adminMode||!validMemberNavigation()||handoffBusy||navigationBusy||!canSwitch())return false;
  if(next!==null&&!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(next))return false;
  const session=shopSession,selected=wallets.current(),start=version;
  navigationBusy=true;try{
  // Reuse only the current verified account and chain. Never persist a token in a URL.
  try{await checkHandoffWallet(start,selected,session.address);}catch{if(start===version)reset("钱包或网络已切换，请重新签名查看。");return false;}
  if(shopSession!==session||!validMemberNavigation()||!canSwitch())return false;
  const url=new URL("./",location.href);const cache=new URL(location.href).searchParams.get("v");if(cache)url.searchParams.set("v",cache);if(next)url.searchParams.set("store",next);
  try{history.replaceState(null,"",url.href);}catch{location.assign(url.href);return false;}
  storeRoute=next;memberView=next?"catalog":view;
  clearPanels();
  document.title=next?"SIDUO 独立店铺":"SIDUO 会员商城";
  el("workspace-title").textContent=next?"独立店铺":"会员商城";
  el("workspace-label").textContent=next?"SIDUO / 独立商家":"SIDUO / 会员商城";
  el("workspace-hint").textContent=next?"连接会员钱包查看店铺及已审核商品。":"仅限已审核会员；正式支付未开放前请勿转账。";
  el("own-shop").hidden=Boolean(next);busyUI(false);window.scrollTo(0,0);
  note(next?"正在读取独立店铺…":"正在返回会员商城…");
  await openMember();
  if(start!==version||shopSession!==session)return false;
  if(!next&&view==="store-products"&&!ownStore){memberView="store";showCurrentView();}
  if(!next&&view==="orders"&&dashboardKey)await refreshFormalOrders();
  return true;
  }finally{navigationBusy=false;}
 }
 const storefrontReturn=el("storefront-return");
 storefrontReturn.onclick=e=>{
  if(!storeRoute||!ordinaryNavigation(e)||!validMemberNavigation())return;
  e.preventDefault();void switchStoreRoute(null,"catalog");
 };
 async function openSignedStore(){
  const initial=shopSession,start=version,route=storeRoute,selected=wallets?.current();
  const current=()=>!!route&&shopSession===initial&&initial?.role==="member"&&initial.expiresAt>Date.now()&&version===start&&storeRoute===route&&selected&&wallets.current()===selected;
  if(!current())return;
  let legacy=null;
  const listingId=x=>typeof x==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
  const validStore=d=>d?.id===route&&typeof d.name==="string"&&Array.isArray(d.items)&&d.items.every(x=>listingId(x?.id));
  // The server has already verified viewer membership in store_view. Only
  // that response's explicit owner relation may avoid a full dashboard read.
  await act("store_view",[route],d=>{
   if(!current())return;
   if(!validStore(d))throw Error("STORE_NOT_FOUND");
   if(typeof d.viewer_owns_store!=="boolean"){legacy=d;return}
   ownListingIds=new Set(d.viewer_owns_store?d.items.map(x=>x.id):[]);
   drawStorefront(d);
  });
  // Mixed release / old server: keep the original member dashboard check.
  // If that read fails, never assume the visitor is not the seller.
  if(legacy&&current())await act("member_dashboard",[],d=>{
   if(!current())return;
   const mine=d?.listings?.mine;
   if(!Array.isArray(mine)||mine.some(x=>!listingId(x?.id))){note("暂时无法核验商家身份，请刷新后重试。");return;}
   ownListingIds=new Set(mine.map(x=>x.id));
   drawStorefront(legacy);
  });
 }
 async function openMember(){
  if(adminMode)return;
  if(storeRoute&&shopSession?.role==="member")return openSignedStore();
  await act(shopSession?"member_dashboard":"member_sign_in",[],d=>renderDashboard(d,false));
  if(storeRoute&&shopSession?.role==="member")return openSignedStore();
 }
 async function chooseView(view){
  const previous=memberView;
  if(["store-products","store-orders"].includes(view)&&!ownStore)return;
  if(view==="favorites"&&!favoriteEnabled)return;
  if(previous!==view&&(generalOrderIdentity||generalOrderStop)){formalClear();}
  memberView=view;showCurrentView();
  if(!shopSession||!dashboardKey||storeRoute||(view==="catalog"&&previous!=="catalog"))await openMember();
  if(shopSession?.role==="member"&&!storeRoute){
   showCurrentView();
   note(view==="store"?"在这里查看经营概览、店铺分享及商品情况。":view==="store-products"?"在这里上架、编辑商品和管理库存。":view==="store-orders"?"仅展示你的销售订单及交付事项。":view==="orders"?"这里展示你的购买和销售订单。":"这里展示已审核上架的商品。");
   if(view==="orders"||ownStore&&["store","store-orders"].includes(view))await refreshFormalOrders();
   if(view==="favorites")void favoriteUI?.read();
  }
 }
 el("member").onclick=()=>{
   if(!adminMode&&!shopSession){
     const destination=storeRoute?"store:"+storeRoute:memberView==="orders"?"shop-orders":memberView==="favorites"?"shop-favorites":"mall";
     location.assign("../member/?entry=login&v=app-entry-audit-20270102-2027&siduo-view="+encodeURIComponent(destination));return;
   }
   return withButton(el("member"),()=>chooseView("catalog"));
 };
 el("member-orders").onclick=()=>withButton(el("member-orders"),()=>chooseView("orders"));
 if(el("member-favorites"))el("member-favorites").onclick=()=>{if(validMemberNavigation()&&canSwitch()&&!handoffBusy)void chooseView("favorites")};
 el("own-shop").onclick=()=>withButton(el("own-shop"),()=>chooseView("store"));
 el("admin").onclick=()=>withButton(el("admin"),()=>{if(!adminMode)return;if(shopSession?.role==="member"){if(!canSwitch())return;reset("已退出会员商城。");}return act(shopSession?"admin_dashboard":"admin_sign_in",[],d=>renderDashboard(d,true));});
 function clearFavorites(){favoriteEpoch++;favoriteUI?.dispose();favoriteUI=null;favoriteInit=false;favoriteOwner=null;favoriteEnabled=false;el("favorite-list")?.replaceChildren();}
 async function openFavoriteProduct(id){
  if(!validMemberNavigation()||!canSwitch()||handoffBusy||storeRoute)return;
  await chooseView("catalog");const start=version,owner=shopSession?.address,host=el("listing-catalog");
  const show=()=>{if(version!==start||shopSession?.address!==owner||memberView!=="catalog")return true;
   const card=Array.from(host.querySelectorAll("[data-favorite-kind=product]")).find(x=>x.dataset.favoriteId===id);if(!card)return false;
   for(let p=card.parentElement;p&&p!==host;p=p.parentElement)if(p.tagName==="DETAILS")p.open=true;
   const details=card.querySelector("details");if(details)details.open=true;
   card.scrollIntoView({block:"center",behavior:"smooth"});return true;};
  if(show())return;
  let done=false;const o=new MutationObserver(()=>{if(show()){done=true;o.disconnect()}});o.observe(host,{childList:true,subtree:true});setTimeout(()=>{o.disconnect();if(!done&&!show()&&version===start&&memberView==="catalog")note("此商品目前不在已审核商城列表中，请稍后重试。");},3500);
 }
 async function ensureFavorites(){
  if(adminMode||!el("favorite-list")||shopSession?.role!=="member")return;
  const current=shopSession,selected=wallets?.current(),start=version,owner=current.address;
  if(!selected||favoriteUI||favoriteInit)return;favoriteInit=true;favoriteOwner=owner;const generation=++favoriteEpoch;
  const alive=()=>favoriteEpoch===generation&&version===start&&shopSession?.role==="member"&&shopSession.address===owner&&shopSession.expiresAt>Date.now()&&wallets.current()===selected&&favoriteOwner===owner;
  const request=async(op,data)=>{if(!alive())throw Error("SESSION");await checkHandoffWallet(start,selected,owner);const s=shopSession;
    const r=await fetch(config.endpoint+"/functions/v1/wallet-member-favorites",{method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json"},body:JSON.stringify({op,session:s.token,...data}),cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(10000)});
    const result=await r.json();await checkHandoffWallet(start,selected,owner);if(!r.ok||!alive())throw Error("UNAVAILABLE");return result;};
  try{const mod=await import("./member-favorites-20270102.mjs?v=favorites-closed-20270102");if(!alive())return;
   favoriteUI=mod.mountFavorites({root:document.querySelector("main"),host:el("favorite-list"),request,alive,onFlags:flags=>{if(!alive())return;favoriteEnabled=flags.product||flags.store;if(!favoriteEnabled&&memberView==="favorites")memberView="catalog";showCurrentView();},notice:note,openProduct:openFavoriteProduct,openStore:id=>void switchStoreRoute(id,"catalog")});
  }catch{if(alive()){favoriteEnabled=false;if(memberView==="favorites")memberView="catalog";showCurrentView();}}finally{if(alive())favoriteInit=false;}
 }
 async function checkHandoffWallet(id,selected,address){
   if(id!==version||selected!==wallets?.current())throw Error("HANDOFF");
   const [accounts,chain]=await Promise.all([selected.request({method:"eth_accounts"}),selected.request({method:"eth_chainId"})]);
   if(id!==version||selected!==wallets?.current()||accounts?.[0]?.toLowerCase()!==address||chain!=="0x38")throw Error("HANDOFF");
 }
 // Visual transition only; credentials and grant verification remain in existing handlers.
 let shopHandoffProgressSequence=0;
 function shopHandoffProgress(state){
   const box=el("shopHandoffProgress");
   if(!box)return;
   const seq=++shopHandoffProgressSequence;
   if(state){document.body.dataset.siduoHandoff=state;box.textContent=state==="shop-out"?"正在返回会员中心…":"正在接续会员登录…";box.hidden=false;}
   else{delete document.body.dataset.siduoHandoff;box.hidden=true;}
    return seq;
 }
 window.addEventListener("pageshow",e=>{if(e.persisted)shopHandoffProgress(null);});
 async function restoreShop(){
   if(adminMode)return;
   const normalEntry=pageQuery.get("phone-pilot")!=="1";
   const requestedView=storeRoute?"store:"+storeRoute:memberView==="orders"?"shop-orders":memberView==="favorites"?"shop-favorites":"mall";
   const returnToLogin=()=>location.replace("../member/?entry=login&v=app-entry-audit-20270102-2027&siduo-view="+encodeURIComponent(requestedView));
   const grant=consumeHandoff(handoffKeys.forward);
   if(!grant){
     if(normalEntry&&(document.documentElement.dataset.siduoArrival==="shop"||["shop-orders","shop-favorites"].includes(requestedView)))returnToLogin();
     return;
   }
   const id=version;
   handoffBusy=true;shopHandoffProgress("shop-in");note("正在接续会员登录…");
   try{
     const selected=await wallets?.restoreConnected(grant.wallet,"0x38",true);
     if(!selected||id!==version)throw Error("WALLET");
     bind(selected);
     await checkHandoffWallet(id,selected,grant.wallet);
     const result=await exchangeHandoff({action:"take",wallet:grant.wallet,code:grant.code});
     await checkHandoffWallet(id,selected,grant.wallet);
     const token=result?.session?.token, expiresAt=result?.session?.expiresAt, proof=result?.continuation;
     if(result.wallet!==grant.wallet||typeof token!=="string"||!/^[A-Za-z0-9_.-]{40,180}$/.test(token)||
        !Number.isSafeInteger(expiresAt)||expiresAt<=Date.now()||expiresAt>Date.now()+1860000||
        typeof proof!=="string"||proof.length<40||proof.length>2048)throw Error("SESSION");
     shopSession={token,expiresAt:Math.min(expiresAt,Date.now()+1800000),address:grant.wallet,role:"member"};
     continuation=proof;
     const keep=shopSession;
     sessionTimer=setTimeout(()=>{if(shopSession===keep)reset("商城登录已过期，请重新签名登录。");},shopSession.expiresAt-Date.now());
     handoffBusy=false;
     await openMember();
     if(normalEntry&&!shopSession)returnToLogin();
   }catch{
     if(id===version)reset("没能接续会员登录，请重新登录。");
     // A failed one-time member handoff must never expose the obsolete shop wallet gate.
     // Preserve the original destination; authentication is still performed by the member controller.
     if(normalEntry&&!shopSession)returnToLogin();
   }
   finally{shopHandoffProgress(null);if(id===version)handoffBusy=false;}
 }


 async function readShopPermissions(start,selected,address){
   const s=shopSession;if(!s||s.role!=="admin")throw Error("ADMIN_REQUIRED");
   const res=await fetch(config.endpoint+"/functions/v1/wallet-admin-permissions",{method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json"},body:JSON.stringify({op:"me",scope:"shop-admin",session:s.token}),cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(12000)});
   if(!res.ok)throw Error("ADMIN_REQUIRED");const p=(await res.json()).result;
   await checkHandoffWallet(start,selected,address);
   if(shopSession!==s||!p||p.wallet!==address||p.mall!==true||!["members","assets","system","super_admin"].every(k=>typeof p[k]==="boolean"))throw Error("ADMIN_REQUIRED");
   shopScope=p;showCurrentView();
 }

 const adminSwitchForward="siduo-admin-unified:shop-admin",adminSwitchBack="siduo-admin-unified:member-admin";
 async function adminSwitchRequest(b){
   const res=await fetch(config.endpoint+"/functions/v1/wallet-admin-unified",{method:"POST",headers:{apikey:config.publishableKey,"Content-Type":"application/json"},body:JSON.stringify(b),cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(12000)});
   if(!res.ok)throw Error("SWITCH");return res.json();
 }
 // The server enforces the absolute expiry and one-time consumption. Local receipt time only limits transport.
 function validAdminGrant(g,w,d){return g?.wallet===w&&g.destination===d&&/^[a-f0-9]{64}$/.test(g.code)&&Number.isSafeInteger(g.expiresAt)&&g.expiresAt>=1000000000000&&g.expiresAt<=9999999999999;}
 function freshLocalAdminGrant(g){const t=Date.now();return g?.receivedAt===undefined?g.expiresAt>t-120000&&g.expiresAt<=t+180000:Number.isSafeInteger(g.receivedAt)&&g.receivedAt<=t&&t-g.receivedAt<60000;}
 async function boundedAdminWalletCheck(id,selected,wallet){
   let timer;try{return await Promise.race([checkHandoffWallet(id,selected,wallet),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("WALLET_TIMEOUT")),5000);})]);}finally{clearTimeout(timer);}
 }
 async function restoreUnifiedShop(){
   if(!adminMode)return;
   let g;try{const raw=sessionStorage.getItem(adminSwitchForward);sessionStorage.removeItem(adminSwitchForward);if(!raw)return;g=JSON.parse(raw);}catch{return;}
   if(!/^0x[a-f0-9]{40}$/.test(g?.wallet??"")||!validAdminGrant(g,g.wallet,"shop-admin")||!freshLocalAdminGrant(g))return;
   const id=version;handoffBusy=true;note("正在接续管理员登录…");
   try{
     const selected=await wallets?.restoreConnected(g.wallet,"0x38");
     if(!selected||id!==version)throw Error("WALLET");
     bind(selected);await boundedAdminWalletCheck(id,selected,g.wallet);
     const x=await adminSwitchRequest({op:"take",destination:"shop-admin",wallet:g.wallet,code:g.code});
     await boundedAdminWalletCheck(id,selected,g.wallet);
     const token=x?.session?.token,expiresAt=x?.session?.expiresAt;
     if(x.wallet!==g.wallet||typeof token!=="string"||!/^[A-Za-z0-9_.-]{100,180}$/.test(token)||!Number.isSafeInteger(expiresAt)||expiresAt<=Date.now() )throw Error("SESSION");
     shopSession={token,expiresAt:Math.min(expiresAt,Date.now()+1800000),address:g.wallet,role:"admin"};const keep=shopSession;
     sessionTimer=setTimeout(()=>{if(shopSession===keep)reset("商城登录已过期，请重新签名登录。");},shopSession.expiresAt-Date.now());
     handoffBusy=false;await act("admin_dashboard",[],d=>renderDashboard(d,true));
   }catch{if(id===version)reset("没能接续管理员登录，请在商城重新签名。");}
   finally{if(id===version)handoffBusy=false;}
 }
 async function goUnifiedAdmin(section="members"){
   if(!adminMode||shopSession?.role!=="admin"||handoffBusy)return;
   const scope={members:"members",payout:"assets",announcements:"system"}[section];
   if(!scope||!shopScope||shopScope[scope]!==true){note("当前管理员无此模块权限。");return;}
   if(!canSwitch())return;
   const id=version,s=shopSession,selected=wallets?.current();handoffBusy=true;
   try{
     if(!selected||Date.now()>=s.expiresAt)throw Error("SESSION");
     await boundedAdminWalletCheck(id,selected,s.address);
     const g=await adminSwitchRequest({op:"issue",destination:"member-admin",session:s.token});
     await boundedAdminWalletCheck(id,selected,s.address);
     if(shopSession!==s||Date.now()>=s.expiresAt||!validAdminGrant(g,s.address,"member-admin"))throw Error("SWITCH");
     sessionStorage.setItem(adminSwitchBack,JSON.stringify({...g,receivedAt:Date.now(),section:["members","payout","announcements"].includes(section)?section:"members"}));
     location.assign("../admin/?v=handoff-clock-20261223");
   }catch{if(id===version)note("未能接续登录，请重试或重新登录统一后台。");}
   finally{if(id===version)handoffBusy=false;}
 }
 for(const b of el("unified-admin-areas").querySelectorAll("[data-section]"))b.onclick=()=>void goUnifiedAdmin(b.dataset.section);

 const returnLink=el("member-center-return");
 returnLink.onclick=async event=>{
   if(adminMode&&shopSession?.role==="admin"&&shopScope?.members===true&&event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){event.preventDefault();return void goUnifiedAdmin();}
   if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||
      adminMode||shopSession?.role!=="member"||!continuation)return;
   event.preventDefault();
   if(handoffBusy||!canSwitch())return;
   handoffBusy=true;const transition=shopHandoffProgress("shop-out");let leaving=false;
   const id=version, current=shopSession, selected=wallets?.current();
   try{
     if(!selected||Date.now()>=current.expiresAt)throw Error("SESSION");
     await checkHandoffWallet(id,selected,current.address);
     const grant=await exchangeHandoff({action:"return_issue",session:current.token,continuation});
     await checkHandoffWallet(id,selected,current.address);
     if(shopSession!==current||Date.now()>=current.expiresAt)return;
     stashHandoff(handoffKeys.back,grant,current.address);
     location.assign(returnLink.href);leaving=true;setTimeout(()=>{if(shopHandoffProgressSequence===transition)shopHandoffProgress(null);},6000);
   }catch{
     if(id===version)note("没能接续登录。请重试，或在新标签页打开会员中心重新登录。");
   }finally{if(!leaving)shopHandoffProgress(null);if(id===version)handoffBusy=false;}
 };
 el("logout").onclick=()=>{
   const returnHome=!adminMode&&shopSession?.role==="member";
   if(returnHome)document.body.dataset.siduoLogout="shop";
   reset("已退出商城。");
   if(!returnHome)return;
   try{sessionStorage.removeItem(handoffKeys.forward);sessionStorage.removeItem(handoffKeys.back);}catch{}
   setTimeout(()=>{delete document.body.dataset.siduoLogout;},8000);
   location.replace("/");
 };
 showCurrentView();busyUI(false);note(adminMode?"请选择已授权的管理员钱包。":"");
 if(adminMode)void restoreUnifiedShop();else void restoreShop();
})();



