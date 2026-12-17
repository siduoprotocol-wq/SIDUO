(() => {
 "use strict";
 const config = Object.freeze({"endpoint":"https://iboscmmfdiqrmahbeeqg.supabase.co","publishableKey":"sb_publishable_7cgdLQ94jjtyKlFRC-FV7A_Kne79Z7e"});
 if (!config || location.origin!=="https://siduoprotocol.com" ||
     config.endpoint!=="https://iboscmmfdiqrmahbeeqg.supabase.co" ||
     !/^sb_publishable_[A-Za-z0-9_-]{20,120}$/.test(config.publishableKey)) return;
 const el=id=>document.getElementById(id), note=s=>el("status").textContent=s;
 const states={placed:"已提交",preparing:"处理中",fulfilled:"已完成",cancelled:"已取消"};
 let version=0,busy=false,provider,shopSession,sessionTimer,dashboardKey;
 const disabledBefore=new Map();
 const pending=new Map(), drafts=new Map();
 function clearPanels(){dashboardKey=undefined;el("draft-box").replaceChildren();el("items").replaceChildren();el("orders").replaceChildren();}
 function leave(){clearTimeout(sessionTimer);sessionTimer=undefined;shopSession=undefined;}
 function reset(message="钱包或网络已切换，请重新签名查看。"){version++;leave();drafts.clear();clearPanels();note(typeof message==="string"?message:"钱包或网络已切换，请重新签名查看。");if(!busy)busyUI(false);}
 function bind(next){
  if(provider===next)return;
  for(const event of ["accountsChanged","chainChanged","disconnect"])provider?.removeListener?.(event,reset);
  provider=next;
  for(const event of ["accountsChanged","chainChanged","disconnect"])provider?.on?.(event,reset);
 }
 const wallets=window.SIDUOWalletPicker?.create(el("walletPicker"),()=>{bind(undefined);reset();});
 function node(tag,s){const e=document.createElement(tag);if(s!==undefined)e.textContent=s;return e;}
 function button(text,action,disabled=false){const e=node("button",text);e.disabled=disabled;e.onclick=action;return e;}
 function busyUI(state){
  for(const id of ["member","admin","walletPicker","logout"])el(id).disabled=state;
  el("admin").textContent=shopSession?.role==="admin"?"刷新后台":"签名登录后台";
  el("member").textContent=shopSession?.role==="member"?"刷新商城":"签名进入会员商城";
  el("logout").hidden=!shopSession;
  if(state){
   document.querySelectorAll("#draft-box button,#items button,#orders button").forEach(b=>{disabledBefore.set(b,b.disabled);b.disabled=true;});
  }else{
   for(const [control,disabled] of disabledBefore)control.disabled=disabled;
   disabledBefore.clear();
  }
  for(const id of ["items","orders"])el(id).setAttribute("aria-busy",String(state));
 }
 const adminOps=new Set(["admin_dashboard","product","adjust","advance"]),memberOps=new Set(["member_dashboard","place"]);
 async function act(op,args,render,requestKey){
  if(busy)return;
  const selected=wallets?.current();
  if(!selected){note("请先选择已安装的钱包。");return;}
  const role=adminOps.has(op)||op==="admin_sign_in"?"admin":"member";
  const usingSession=adminOps.has(op)||memberOps.has(op);
  if(usingSession&&(!shopSession||shopSession.role!==role||Date.now()>=shopSession.expiresAt)){reset("商城登录已过期，请重新签名登录。");return;}
  const currentSession=usingSession?shopSession:null;
  const start=version;
  let pendingId;
  const isRead=["member_sign_in","member_dashboard","admin_sign_in","admin_dashboard"].includes(op);
  busy=true;busyUI(true);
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
    const response=await fetch(config.endpoint+"/functions/v1/wallet-shop",{method:"POST",cache:"no-store",credentials:"omit",redirect:"error",
      signal:AbortSignal.timeout(20000),headers,body:JSON.stringify(payload)});
    const body=await response.json();
    if(!response.ok){
     const error=Error(body.error||"SHOP_UNAVAILABLE");error.status=response.status;throw error;
    }
    return body;
   }
   let body;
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
    note("请在钱包签名登录。保持连接并继续操作时，登录会自动续期。");
    const signature=await selected.request({method:"personal_sign",params:["0x"+hex,address]});
    await verify();
    if(Date.now()-Date.parse(issued)>=120000)throw Error("SHOP_SIGNATURE_INVALID");
    sent=true;
    body=await send({wallet:address,operation:op,args,nonce,issued,signature});
   }
   if(pendingId)pending.delete(pendingId);
   await verify();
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
   if(isRead)render(body.data);
   else{
    try{
     const fresh=await send({operation:role==="admin"?"admin_dashboard":"member_dashboard",args:[]},currentSession.token);
     await verify();
     renew(fresh.session);
     const input=document.getElementById("draft-title");
     if(op==="product"&&input&&args[2]===false&&drafts.get(args[1])===args[0]&&"测试商品 · "+input.value.trim()===args[1])input.value="";
     renderDashboard(fresh.data,role==="admin");
     note(op==="place"?"测试订单已提交，不付款、不发货。":"操作已保存，后台已更新。");
    }catch(error){
     if(start!==version)return;
     if(["SHOP_ADMIN_SESSION_EXPIRED","ADMIN_REQUIRED","MEMBER_REQUIRED"].includes(error.message))reset("操作已保存；如需继续，请重新签名登录。");
     else note("操作已保存，但列表未刷新。点刷新按钮即可，不用重新签名。");
    }
   }
  }catch(error){
   if(pendingId&&(!sent||(sent&&error.status>=400&&error.status<500)))pending.delete(pendingId);
   if(start!==version)return;
   if(usingSession&&["SHOP_ADMIN_SESSION_EXPIRED","ADMIN_REQUIRED","MEMBER_REQUIRED","WALLET"].includes(error.message)){
    reset(error.message==="ADMIN_REQUIRED"?"当前钱包没有商城管理员权限。":error.message==="MEMBER_REQUIRED"?"此钱包尚未通过会员审核。":"商城已退出，请选对钱包和网络后重新签名。");
   }else if(error.code===4001)note("已取消签名。");
   else if(error.message==="WALLET")note("请核对钱包，并切换到 BNB Smart Chain。");
   else note(({
     MEMBER_REQUIRED:"此钱包尚未通过会员审核。",ADMIN_REQUIRED:"此钱包没有商城管理员权限。",
     ITEM_UNAVAILABLE:"测试库存不足，订单未提交。",INVALID_PRODUCT:"商品信息无效，未保存。",SHOP_SIGNATURE_INVALID:"签名已过期或不匹配，请重试。",
     SHOP_ADMIN_SESSION_UNAVAILABLE:"后台登录暂不可用。请稍后再试。",SHOP_MEMBER_SESSION_UNAVAILABLE:"会员商城登录暂不可用。请稍后再试。",SHOP_SESSION_UNAVAILABLE:"商城登录暂不可用。请稍后再试。",
     INVALID_ORDER_TRANSITION:"订单状态已变化，请刷新。",INVALID_STOCK_BALANCE:"调整后库存不能小于零。"
   })[error.message]??"结果待确认，重新查看状态后再继续。");
  }finally{busy=false;busyUI(false);}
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
   return act("product",[drafts.get(display),display,false]);
  };
  return form;
 }
 function renderDashboard(view,adm){
  if(!Array.isArray(view?.items)||!Array.isArray(view?.orders))throw Error("SHOP_UNAVAILABLE");
  const key=JSON.stringify([adm,view.items,view.orders]);
  if(key===dashboardKey){note(adm?"后台已是最新状态。":"已加载你的商城和订单。");return;}
  const items=document.createDocumentFragment(), orders=document.createDocumentFragment();
  el("items-title").textContent=adm?"库存管理":"测试商品";
  el("orders-title").textContent=adm?"后台订单":"我的订单";
  if(adm){
   const host=el("draft-box"), oldForm=host.querySelector("form.product-form");
   const form=oldForm??draftForm();
   form.shopItems=view.items;
   if(!oldForm)host.append(form);
  }
  for(const item of view.items){
   const card=node("article");card.className="card";card.append(node("h3",item.title));
   card.append(node("p",adm?"可用库存："+item.available:item.in_stock?"有库存":"暂无库存"));
   if(adm){
    card.append(node("p","编号："+item.sku),node("p",item.is_active?"已上架":"未上架"));
    for(const delta of [1,-1])card.append(button(delta>0?"补货 +1":"减少 −1",()=>act("adjust",[item.sku,delta],null,item.sku+"|"+delta),delta<0&&!item.available));
    const next=!item.is_active,label=next?"上架测试商品":"下架测试商品";
    card.append(button(label,()=>{if(window.confirm(next?"上架后，已审核测试会员可以看到并提交测试单。继续？":"下架后停止接受新测试订单，不改变既有订单。继续？"))return act("product",[item.sku,item.title,next]);},next&&!item.available));
   }
   else card.append(button("提交 1 件测试订单",()=>{if(window.confirm("提交 1 件测试订单？不收款、不发货。"))return act("place",[item.sku,1],null,item.sku);},!item.in_stock));
   items.append(card);
  }
  for(const order of view.orders){
   const card=node("article");card.className="card";card.append(node("h3",states[order.status]??order.status),node("p",order.sku+" × "+order.quantity),node("p","编号："+order.id.slice(0,8)));
   if(adm&&["placed","preparing"].includes(order.status)){
    const next=order.status==="placed"?"preparing":"fulfilled";
    card.append(button(next==="preparing"?"开始处理":"完成订单",()=>act("advance",[order.id,next])),
      button("取消并返还库存",()=>{if(window.confirm("取消这笔测试订单并返还库存？"))act("advance",[order.id,"cancelled"]);}));
   }
   orders.append(card);
  }
  if(!view.orders.length)orders.append(node("p","暂无测试订单。"));
  el("items").replaceChildren(items);el("orders").replaceChildren(orders);
  dashboardKey=key;
  note(adm?"已打开商城后台。":"已加载你的商城和订单。");
 }
 el("member").onclick=()=>{if(busy)return;if(shopSession?.role==="admin")reset("已退出后台。");return act(shopSession?"member_dashboard":"member_sign_in",[],d=>renderDashboard(d,false));};
 el("admin").onclick=()=>{if(busy)return;if(shopSession?.role==="member")reset("已退出会员商城。");return act(shopSession?"admin_dashboard":"admin_sign_in",[],d=>renderDashboard(d,true));};
 el("logout").onclick=()=>reset("已退出商城。");
 busyUI(false);note("请选择钱包，签名查看会员商城或后台。");
})();

