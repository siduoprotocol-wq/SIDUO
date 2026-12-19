(() => {
 "use strict";
 if(location.origin!=="https://mall-checkout-qa.siduo-staging.pages.dev")return;
 const el=id=>document.getElementById(id),jobs=new Set(),listingCatalog=new Map();
 /* MALL_COMPONENTS */
 const catalog=[
  {id:"notes",title:"布面笔记本",description:"虚拟商品 · A5 规格，深蓝色",simulation:{price:"100",version:1}},
  {id:"bag",title:"棉布手提袋",description:"虚拟商品 · 原色，长肩带",simulation:{price:"60",version:1}}
 ];
 const orders=new Map();
 function act(op,args,render,_key,report){
  const [id,value,version]=args;
  const offer=catalog.find(item=>item.id===id)?.simulation;
  if(op==="sim_quote"&&offer?.version===version&&["USDT","USDC"].includes(value)){
   const order={id:crypto.randomUUID(),state:"held",currency:value,total:offer.price,expires:Date.now()+60000};
   orders.set(id,order);
   render(order);
   return;
  }
  const order=orders.get(id);
  orders.delete(id);
  if(op!=="sim_confirm"||!order||order.id!==value||Date.now()>=order.expires){
   report("模拟报价已过期或已使用，请重置演示。","SIM_STALE");
   return;
  }
  render({state:"confirmed"});
 }
 const enter=el("member");
 enter.disabled=false;
 el("status").textContent="演示访客 · 无需登录，不验证会员身份。";
 enter.onclick=()=>{
  orders.clear();
  listingCatalog.clear();
  el("listing-catalog").replaceChildren();
  el("listing-catalog-panel").hidden=false;
  enter.textContent="重置演示";
  el("status").textContent="虚拟商品 · 报价保留 60 秒。重置或刷新后清空本次模拟。";
  /* MALL_CATALOG */
 };
})();
