import {incomingDestinationMessage} from "./admin-preview.mjs";

const endpoint="https://vzqrbdgdbqfhunuthmiz.supabase.co/functions/v1/wallet-shop-incoming-preview";
// Call with the currently selected admin wallet and its in-memory shop session.
// The caller must discard the panel when wallet or account changes.
export function incomingAdminPreviewClient({site,actor,sessionToken,publishableKey,signMessage,fetcher=fetch,now=Date.now}){
 if(site!=="https://staging.siduoprotocol.com")throw Error("INCOMING_PREVIEW_ONLY");
 actor=typeof actor==="string"?actor.toLowerCase():"";
 if(!/^0x[a-f0-9]{40}$/.test(actor))throw Error("ADMIN_SESSION_REQUIRED");
 const request=async body=>{
  const token=sessionToken();
  if(typeof token!=="string"||!token)throw Error("ADMIN_SESSION_REQUIRED");
  const response=await fetcher(endpoint,{method:"POST",redirect:"error",credentials:"omit",cache:"no-store",
   headers:{"content-type":"application/json",apikey:publishableKey,"x-siduo-shop-session":token},body:JSON.stringify(body)});
  const result=await response.json();
  if(!response.ok)throw Error(result?.error??"SHOP_UNAVAILABLE");
  return result.data;
 };
 return {
  read:()=>request({operation:"incoming_destination_admin_view"}),
  readReceipts:()=>request({operation:"incoming_admin_receipts"}),
  async save({recipient,revision}){
   const before=sessionToken();
   if(typeof before!=="string"||!before)throw Error("ADMIN_SESSION_REQUIRED");
   const nonce=crypto.randomUUID().replaceAll("-",""),issued=new Date(now()).toISOString();
   const signature=await signMessage(incomingDestinationMessage({actor,recipient,revision,nonce,issued}),actor);
   if(sessionToken()!==before)throw Error("ADMIN_SESSION_CHANGED");
   return request({operation:"incoming_destination_admin_set",recipient,revision,nonce,issued,signature});
  }
 };
}
