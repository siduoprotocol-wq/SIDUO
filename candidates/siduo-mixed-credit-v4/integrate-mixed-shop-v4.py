"""Create a candidate from the exact current V3 site module, not a live publish."""
import sys,pathlib
src=pathlib.Path(sys.argv[1]).read_text()
def replace_once(old,new):
 global src
 if src.count(old)!=1: raise SystemExit(f'Unexpected current portal module anchor ({src.count(old)}): {old[:100]}')
 src=src.replace(old,new,1)
# New module will be copied to the same portal/shop directory only with separate production approval.
src='import {createMixedBrowserApi,attachMixedCreditOption,mountMixedDirectCheckout,createMixedWalletClient,createMixedAdminWalletClient,renderMixedOrderCard} from "./mixed-member-wallet-ui-v4.mjs?v=closed-reward-v4";\nconst MIXED_UI_READY=false; // separate controlled activation; normal V3 untouched\n'+src
replace_once(' selector.onchange=qty.oninput=update;update();',''' selector.onchange=qty.oninput=update;update();
 const mixedApi=createMixedBrowserApi({getSession,role:"member",publishableKey,fetcher});
 let mixedOption=null,mixedStatus=null;
 if(MIXED_UI_READY&&supported.includes("SO"))void (async()=>{try{mixedStatus=await mixedApi({op:"status"});if(mixedStatus?.status==="available"&&host.isConnected)mixedOption=await attachMixedCreditOption({host,assetSelector:selector,qtyInput:qty,item,getSession,api:mixedApi,provider,storage,statusOverride:mixedStatus,checkBalance:raw=>generalPreOrderBalance(provider,getSession().address,"SO",raw)})}catch{}})();
 const mixedCheckout=order=>mountMixedDirectCheckout({host,created:order,api:mixedApi,provider,getSession,storage,onOpenOrder:onCreated});''')
anchor='  const k="SIDUO:MALL:REQUEST:"+s.address+":"+item.id+":"+a+":"+n;let request=storage.getItem(k);'
replace_once(anchor,'''  if(MIXED_UI_READY&&a==="SO"&&(mixedStatus?.status==="available"||storage.getItem("siduo:mixed-request:v4:"+s.address+":"+item.id))){
   let originalMixed=null;try{const response=await mixedApi({op:"orders"});if(Array.isArray(response.orders))originalMixed=response.orders;}catch{}
   if((mixedOption||storage.getItem("siduo:mixed-request:v4:"+s.address+":"+item.id))&&!Array.isArray(originalMixed))throw Error("暂无法核对原奖励订单，请勿重复下单");
   if(originalMixed){
    for(const o of originalMixed)mixedOption?.controller.clearVerifiedTerminal(o);
    const pending=originalMixed.filter(o=>o.role==="buyer"&&o.listingId===item.id&&Number(o.units)===n&&["reserved","awaiting_payment"].includes(o.state));
    if(pending.length>1){status.textContent="已有多笔原抵扣订单，请前往我的订单核验。";return}
    if(pending.length===1){mixedCheckout(pending[0]);return}
   }
   if(mixedOption?.selected()){
    const original=mixedOption.controller.resume();
    if(original?.submitted&&original.orderId){const found=originalMixed?.find(o=>o.orderId===original.orderId);if(found&&["reserved","awaiting_payment"].includes(found.state)){mixedCheckout(found);return;}}
    const created=await mixedOption.checkout();if(created)mixedCheckout(created);return;
   }
  }
'''+anchor)
replace_once('function generalOrderTime(o){\n const p=', '''function generalOrderTime(o){
 if(o?.mode==="mixed_v4"){const t=Date.parse(o.createdAt);return Number.isFinite(t)?Math.floor(t/1000):null}
 const p=''')
replace_once(' const api=generalApi(current,initial?.role,publishableKey,fetcher);',''' const api=generalApi(current,initial?.role,publishableKey,fetcher),mixedApi=createMixedBrowserApi({getSession:current,role:initial?.role,publishableKey,fetcher});''')
replace_once('const admin=s.role==="admin",g=admin?await api({op:"list"}):await api({op:"status"}),list=admin?g.orders:(await api({op:"orders"})).orders,active=["intake","settlement"].includes(g.phase);','''const admin=s.role==="admin",g=admin?await api({op:"list"}):await api({op:"status"}),normalList=admin?g.orders:(await api({op:"orders"})).orders,active=["intake","settlement"].includes(g.phase);
  let mixedList=[];if(MIXED_UI_READY)try{const r=await mixedApi({op:admin?"list":"orders"});if(Array.isArray(r.orders))mixedList=r.orders.map(o=>({...o,id:o.orderId}));}catch{}
  const list=Array.isArray(normalList)?[...normalList,...mixedList]:normalList;
  const mixedWallet=!MIXED_UI_READY||admin?null:createMixedWalletClient({provider,getSession:current,memberApi:mixedApi,storage});
  const mixedAdmin=MIXED_UI_READY&&admin?createMixedAdminWalletClient({provider,getSession:current,reviewerApi:mixedApi,storage}):null;''')
replace_once('for(const o of generalOrderNewest(list)){if(!U2.test(o.id??"")','''for(const o of generalOrderNewest(list)){if(o.mode==="mixed_v4"){try{host.append(renderMixedOrderCard({doc,order:o,memberWallet:mixedWallet,adminWallet:mixedAdmin,api:mixedApi,onRefresh:refresh}))}catch{}continue}if(!U2.test(o.id??"")''')
pathlib.Path(sys.argv[2]).write_text(src)
