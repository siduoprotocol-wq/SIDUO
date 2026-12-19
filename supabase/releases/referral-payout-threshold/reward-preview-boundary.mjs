const SITE="https://reward-payout-qa.siduo-staging.pages.dev";
const TEST_DB="https://vzqrbdgdbqfhunuthmiz.supabase.co";
const address=/^0x[0-9a-f]{40}$/;
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Vary":"Origin"};
const actions=new Map([["member_snapshot","member"],["admin_snapshot","admin"],["handoff","admin"],["receipt","admin"]]);
const write=new Set(["handoff","receipt"]);
const validAddress=x=>typeof x==="string"&&address.test(x)&&x!=="0x"+"0".repeat(40);
const scopes={admin:"reward-preview-admin",member:"reward-preview-member"};
// validateSession must verify the signed session before returning claims; never pass browser claims here.
// The caller wires the test database lazily and provides only these four explicit actions.
export function createRewardPreviewBoundary({endpoint,enabled,writesEnabled,adminWallet,memberWallet,validateSession,dispatch}){
 return async req=>{
  const origin=req.headers.get("Origin");
  if(origin!==SITE||endpoint!==TEST_DB)return new Response(null,{status:403,headers});
  const cors={...headers,"Access-Control-Allow-Origin":SITE,"Access-Control-Allow-Methods":"POST, OPTIONS",
   "Access-Control-Allow-Headers":"content-type, authorization, apikey, x-client-info"};
  const out=(status,v)=> new Response(v===undefined?null:JSON.stringify(v),{status,headers:{...cors,"Content-Type":"application/json"}});
  if(req.method==="OPTIONS")return out(204);
  if(req.method!=="POST")return out(405);
  if(enabled!=="enabled")return out(503);
  if(!req.headers.get("Content-Type")?.toLowerCase().startsWith("application/json"))return out(415);
  const token=req.headers.get("Authorization");
  if(typeof token!=="string"||!/^Bearer [A-Za-z0-9_.-]{16,2048}$/.test(token))return out(401);
  let body;
  try{
   const reader=req.body?.getReader(); if(!reader)return out(400);
   const decoder=new TextDecoder("utf-8",{fatal:true}); let chunks="",size=0;
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;
    if(size>4096){void reader.cancel().catch(()=>{});return out(413);} chunks+=decoder.decode(value,{stream:true});}
   body=JSON.parse(chunks+decoder.decode());
  }catch{return out(400);}
  if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(k=>!["action","input"].includes(k))||
     !actions.has(body.action))return out(400);
  const role=actions.get(body.action), expected=role==="admin"?adminWallet:memberWallet;
  if(!validAddress(expected)||adminWallet===memberWallet)return out(503);
  try{
   const claims=await validateSession(token.slice(7),{origin:SITE,endpoint:TEST_DB,scope:scopes[role]});
   if(!claims||claims.scope!==scopes[role]||claims.origin!==SITE||claims.endpoint!==TEST_DB||claims.actor!==expected)return out(401);
   if(write.has(body.action)&&writesEnabled!=="enabled")return out(503);
   const result=await dispatch({origin:SITE,endpoint:TEST_DB,role,actor:claims.actor,action:body.action,input:body.input});
   return out(result.status,result.payload);
  }catch{return out(503);}
 };
}
