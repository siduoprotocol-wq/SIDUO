const stagingOrigin="https://staging.siduoprotocol.com";
const stagingApi="https://vzqrbdgdbqfhunuthmiz.supabase.co/functions/v1/wallet-shop-incoming-preview/member";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const hash=/^0x[a-f0-9]{64}$/;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);

// Staging-only connector; deliberately exposes no wallet methods, and no freeform
// transaction hashes. The server must independently restrict fixture verification.
export function createIncomingMemberPreviewClient({site,enabled=false,sessionToken,publishableKey,fixtures,fetcher=fetch}={}){
 if(site!==stagingOrigin||enabled!==true)throw Error("INCOMING_PREVIEW_ONLY");
 if(typeof sessionToken!=="function"||typeof publishableKey!=="string"||!publishableKey.startsWith("sb_publishable_"))
  throw Error("INCOMING_PREVIEW_CONFIG");
 const correct=fixtures?.correct,wrong=fixtures?.wrong;
 if(typeof correct!=="string"||typeof wrong!=="string"||!hash.test(correct)||!hash.test(wrong)||
   correct===wrong||[correct,wrong].some(v=>/^0x0{64}$/.test(v)))throw Error("INCOMING_PREVIEW_CONFIG");
 const ids={correct,wrong};
 const id=v=>{if(typeof v!=="string"||!uuid.test(v))throw Error("INVALID_INPUT");return v;};
 const request=async body=>{
  const token=sessionToken();
  if(typeof token!=="string"||!token)throw Error("MEMBER_SESSION_REQUIRED");
  const controller=new AbortController();
  const t=setTimeout(()=>controller.abort(),12000);
  try{
   const response=await fetcher(stagingApi,{method:"POST",redirect:"error",credentials:"omit",cache:"no-store",
    signal:controller.signal,headers:{"content-type":"application/json",apikey:publishableKey,"x-siduo-shop-session":token},
    body:JSON.stringify(body)});
   if(sessionToken()!==token)throw Error("MEMBER_SESSION_CHANGED");
   const result=await response.json();
   if(sessionToken()!==token)throw Error("MEMBER_SESSION_CHANGED");
   if(!response.ok)throw Error(result?.error??result?.data?.state??"UNAVAILABLE");
   if(!result||!own(result,"data"))throw Error("UNAVAILABLE");
   return result.data;
  }finally{clearTimeout(t);}
 };
 return Object.freeze({
  recent:()=>request({operation:"recent"}),
  issue:requestId=>request({operation:"issue",id:id(requestId)}),
  resume:instructionId=>request({operation:"resume",id:id(instructionId)}),
  reportFixture:(instructionId,scenario)=>{
   if(!own(ids,scenario))throw Error("INVALID_INPUT");
   return request({operation:"report",id:id(instructionId),hash:ids[scenario]});
  },
 });
}
