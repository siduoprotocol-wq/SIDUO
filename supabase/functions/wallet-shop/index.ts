import { createClient } from "jsr:@supabase/supabase-js@2.120.0";
import { recoverMessageAddress } from "npm:viem@2.58.13";
import { createShopHandler } from "./handler.mjs";
import { shopPilotTarget } from "./target.mjs";
import { createAdminSessions } from "./admin-session.mjs";
const url=Deno.env.get("SUPABASE_URL");
const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??Deno.env.get("SB_SECRET_KEY");
const target=shopPilotTarget(url,Deno.env.get("SIDUO_MEMBER_SHOP_PILOT"));
if (!target || !url || !key) Deno.serve(()=>new Response(null,{status:503}));
else {
 const adminSecret=Deno.env.get("SIDUO_SHOP_ADMIN_SESSION_SECRET")??Deno.env.get("MEMBER_SESSION_SECRET");
 const memberSecret=Deno.env.get("SIDUO_SHOP_MEMBER_SESSION_SECRET")??Deno.env.get("MEMBER_SESSION_SECRET");
 const [adminSessions,memberSessions]=await Promise.all([
   createAdminSessions(adminSecret,target.origin,target.endpoint),
   createAdminSessions(memberSecret,target.origin,target.endpoint,Date.now,"member")
 ]);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 Deno.serve(createShopHandler({
  ...target,adminSessions,memberSessions,
  recover:({message,signature}: {message:string;signature: `0x${string}`})=>recoverMessageAddress({message,signature}),
  dispatch:async (args: {p_actor:string;p_op:string;p_args:unknown[];p_nonce:string;p_issued_at:string})=>{
   if(args.p_op.startsWith("listing_"))return db.rpc("member_listing_request",args);
   const base=await db.rpc("member_shop_request",args);
   if(base.error||!["admin_dashboard","member_dashboard"].includes(args.p_op))return base;
   const listings=await db.rpc("member_listing_request",{
     ...args,p_op:args.p_op==="admin_dashboard"?"listing_admin_view":"listing_member_view",
     p_nonce:crypto.randomUUID().replaceAll("-",""),p_issued_at:new Date().toISOString(),
   });
   return listings.error?base:{data:{...base.data,listings:listings.data},error:null};
  },
 }));
}
