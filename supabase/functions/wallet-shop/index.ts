import { createClient } from "jsr:@supabase/supabase-js@2.120.0";
import { recoverMessageAddress } from "npm:viem@2.58.13";
import { createShopHandler } from "./handler.mjs";
import { shopPilotTarget } from "./target.mjs";
const url=Deno.env.get("SUPABASE_URL");
const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??Deno.env.get("SB_SECRET_KEY");
const target=shopPilotTarget(url,Deno.env.get("SIDUO_MEMBER_SHOP_PILOT"));
if (!target || !url || !key) Deno.serve(()=>new Response(null,{status:503}));
else {
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 Deno.serve(createShopHandler({
  ...target,
  recover:({message,signature}: {message:string;signature: `0x${string}`})=>recoverMessageAddress({message,signature}),
  dispatch:(args: {p_actor:string;p_op:string;p_args:unknown[];p_nonce:string;p_issued_at:string})=>db.rpc("member_shop_request",args),
 }));
}
