import { createClient } from "jsr:@supabase/supabase-js@2.120.0";
import { recoverMessageAddress } from "npm:viem@2.58.13";
import { createShopHandler } from "./handler.mjs";
const url=Deno.env.get("SUPABASE_URL");
const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??Deno.env.get("SB_SECRET_KEY");
// This draft is deliberately pinned to independent testing. Do not add production
// until the staging release is accepted and there is explicit production approval.
const stageApi="https://vzqrbdgdbqfhunuthmiz.supabase.co";
if (!url || new URL(url).origin!==stageApi || !key) Deno.serve(()=>new Response(null,{status:503}));
else {
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 Deno.serve(createShopHandler({
  origin:"https://staging.siduoprotocol.com",endpoint:stageApi,
  recover:({message,signature}: {message:string;signature: `0x${string}`})=>recoverMessageAddress({message,signature}),
  dispatch:(args: {p_actor:string;p_op:string;p_args:unknown[];p_nonce:string;p_issued_at:string})=>db.rpc("member_shop_request",args),
 }));
}
