// This endpoint has no payment, transfer or SO redemption action.
const walletPattern=/^0x[a-f0-9]{40}$/;
const skuPattern=/^[a-z0-9][a-z0-9-]{1,39}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const match=(x,re)=>typeof x==="string"&&re.test(x);
const whole=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max;
const reads=new Set(["catalog","orders","admin_orders","inventory","member_dashboard","admin_dashboard","admin_sign_in","member_sign_in"]);
const adminOps=new Set(["admin_dashboard","product","adjust","advance","listing_review","listing_gate_set","store_policy_set"]),memberOps=new Set(["member_dashboard","place","listing_save","listing_withdraw","store_open","store_view"]);
function allowed(op,a){
 if(!Array.isArray(a))return false;
 if(reads.has(op))return a.length===0;
 if(op==="place")return a.length===3&&match(a[0],skuPattern)&&whole(a[1],1,20)&&match(a[2],uuid);
 if(op==="adjust")return a.length===3&&match(a[0],skuPattern)&&whole(a[1],-100000,100000)&&a[1]!==0&&match(a[2],uuid);
 if(op==="product")return a.length===3&&match(a[0],skuPattern)&&typeof a[1]==="string"&&a[1].trim().length>0&&a[1].length<=120&&!/[\x00-\x1f\x7f]/.test(a[1])&&typeof a[2]==="boolean";
 if(op==="store_open")return a.length===1&&typeof a[0]==="string"&&a[0].trim().length>0&&[...a[0].trim()].length<=60&&!/[\x00-\x1f\x7f]/.test(a[0]);
 if(op==="store_view")return a.length===1&&match(a[0],uuid);
 if(op==="store_policy_set"||op==="listing_gate_set")return a.length===2&&typeof a[0]==="string"&&/^(0|[1-9][0-9]{0,7})(\.[0-9]{1,18})?$/.test(a[0])&&whole(a[1],0,999999999);
 if(op==="listing_save")return a.length===4&&match(a[0],uuid)&&whole(a[1],0,999999999)&&a.slice(2).every((v,i)=>typeof v==="string"&&v.trim().length>0&&[...v.trim()].length<=(i?500:100)&&!/[\x00-\x1f\x7f]/.test(v));
 if(op==="listing_withdraw")return a.length===2&&match(a[0],uuid)&&whole(a[1],1,999999999);
 if(op==="listing_review")return a.length===3&&match(a[0],uuid)&&whole(a[1],1,999999999)&&["approved","rejected"].includes(a[2]);
 if(op==="advance")return a.length===2&&match(a[0],uuid)&&["preparing","fulfilled","cancelled"].includes(a[1]);
 return false;
}
export function shopMessage(origin,service,wallet,operation,args,nonce,issued){
 return ["SIDUO Member Shop","Site: "+origin,"Service: "+service,"Chain ID: 56","Wallet: "+wallet,
  "Action: "+operation,"Parameters: "+JSON.stringify(args),"Nonce: "+nonce,"Issued At: "+issued,
  "Valid for 120 seconds. No token transfers, approvals or payment.",
  ...(operation==="admin_sign_in"?["Starts an admin session for test products, inventory and test orders. Active use renews it; it expires after 30 minutes idle or 24 hours total."]:
      operation==="member_sign_in"?["Starts a member session for products and your own test orders. Active use renews it; it expires after 30 minutes idle or 24 hours total."]:[])].join("\n");
}
const conflict=new Set(["SHOP_SIGNATURE_REPLAY","ITEM_UNAVAILABLE","REQUEST_CONFLICT","INVALID_STOCK_BALANCE","INVALID_ORDER_TRANSITION","ORDER_NOT_FOUND","LISTING_CHANGED","LISTING_GATE_CHANGED","LISTING_GATE_UNSET","LISTING_SO_LOW","STORE_GATE_CHANGED","STORE_GATE_UNSET","STORE_SO_LOW","STORE_ALREADY_OPEN","STORE_NOT_FOUND"]);
async function readBounded(req) {
 if(req.headers.get("Content-Type")?.split(";")[0]!=="application/json"||!req.body)return null;
 const reader=req.body.getReader();
 const parts=[];let size=0;
 try{
  for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>4096){await reader.cancel();return null;}parts.push(value);}
  const bytes=new Uint8Array(size);let at=0;for(const part of parts){bytes.set(part,at);at+=part.length;}
  const b=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  return b&&typeof b==="object"&&!Array.isArray(b)?b:null;
 }catch{return null;}finally{reader.releaseLock();}
}
export function createShopHandler({origin,endpoint,recover,dispatch,adminSessions=null,memberSessions=null,now=Date.now}){
 return async req=>{
  if (!origin || req.headers.get("Origin")!==origin) return new Response(null,{status:403});
  const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"apikey, content-type, x-siduo-shop-session","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Vary":"Origin","X-SIDUO-Shop-Admin-Session":adminSessions?"enabled":"disabled","X-SIDUO-Shop-Member-Session":memberSessions?"enabled":"disabled"};
  const fail=(status,error)=>Response.json({error},{status,headers});
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST")return fail(405,"SHOP_METHOD");
  const b=await readBounded(req);
  const token=req.headers.get("x-siduo-shop-session");
  if(token!==null){
   if(!b||Object.keys(b).some(k=>!["operation","args"].includes(k))||
     (!adminOps.has(b.operation)&&!memberOps.has(b.operation))||!allowed(b.operation,b.args))return fail(400,"SHOP_INPUT_INVALID");
   try{
    const codec=adminOps.has(b.operation)?adminSessions:memberSessions;
    const verified=await codec?.verify(token);
    if(!verified)return fail(401,"SHOP_ADMIN_SESSION_EXPIRED");
    return await run(verified.actor,b.operation,b.args,crypto.randomUUID().replaceAll("-",""),new Date(now()).toISOString(),codec,verified.startedAt);
   }catch{return fail(503,"SHOP_UNAVAILABLE");}
  }
  if(!b|| Object.keys(b).some(k=>!["wallet","operation","args","nonce","issued","signature"].includes(k))||
    !match(b.wallet,walletPattern)||typeof b.operation!=="string"||!allowed(b.operation,b.args)||
    !match(b.nonce,/^[a-f0-9]{32}$/)||!match(b.signature,/^0x[a-fA-F0-9]{130}$/)||
    typeof b.issued!=="string"||!Number.isFinite(Date.parse(b.issued))||new Date(b.issued).toISOString()!==b.issued)
    return fail(400,"SHOP_INPUT_INVALID");
  if(b.operation==="admin_sign_in"&&!adminSessions)return fail(503,"SHOP_ADMIN_SESSION_UNAVAILABLE");
  if(b.operation==="member_sign_in"&&!memberSessions)return fail(503,"SHOP_MEMBER_SESSION_UNAVAILABLE");
  const age=now()-Date.parse(b.issued);
  if(age>=120000||age< -15000)return fail(401,"SHOP_SIGNATURE_INVALID");
  let signer;
  try{signer=await recover({message:shopMessage(origin,endpoint,b.wallet,b.operation,b.args,b.nonce,b.issued),signature:b.signature});}
  catch{return fail(401,"SHOP_SIGNATURE_INVALID");}
  if(signer?.toLowerCase()!==b.wallet)return fail(401,"SHOP_SIGNATURE_INVALID");
  const binding=b.operation==="admin_sign_in"?["admin_dashboard",adminSessions]:
    b.operation==="member_sign_in"?["member_dashboard",memberSessions]:[b.operation,null];
  return await run(b.wallet,binding[0],b.args,b.nonce,b.issued,binding[1]);
  async function run(actor,op,args,nonce,issued,codec,startedAt){
  try{
   const {data,error}=await dispatch({p_actor:actor,p_op:op,p_args:args,p_nonce:nonce,p_issued_at:issued});
   if(error){
    if(["ADMIN_REQUIRED","MEMBER_REQUIRED"].includes(error.message))return fail(403,error.message);
    if(error.message==="SHOP_SIGNATURE_INVALID")return fail(401,"SHOP_SIGNATURE_INVALID");
    if(["INVALID_LISTING","INVALID_LISTING_GATE","INVALID_STORE","INVALID_STORE_GATE"].includes(error.message))return fail(400,error.message);
    if(["LISTING_CHAIN_UNAVAILABLE","STORE_CHAIN_UNAVAILABLE"].includes(error.message))return fail(503,error.message);
    if(conflict.has(error.message))return fail(409,error.message);
    return fail(503,"SHOP_UNAVAILABLE");
   }
   const session=codec?await codec.issue(actor,startedAt):null;
   return Response.json(session?{data,session}:{data},{status:200,headers});
  }catch{return fail(503,"SHOP_UNAVAILABLE");}
  }
 };
}

