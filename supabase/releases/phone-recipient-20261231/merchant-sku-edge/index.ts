import {createClient} from "jsr:@supabase/supabase-js@2.120.0";
import {createAdminSessions} from "./admin-session.mjs";
import {shopPilotTarget} from "./target.mjs";
import {createSkuHandler} from "./handler.mjs";
import {readSo} from "./listing-balance.mjs";
const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??Deno.env.get("SB_SECRET_KEY");
const target=shopPilotTarget(url,Deno.env.get("SIDUO_MEMBER_SHOP_PILOT"));
const secret=Deno.env.get("SIDUO_SHOP_MEMBER_SESSION_SECRET")??Deno.env.get("MEMBER_SESSION_SECRET");
if(!target||!url||!key)Deno.serve(()=>new Response(null,{status:503}));else {
 const codec=await createAdminSessions(secret,target.origin,target.endpoint,Date.now,"member");
 if(!codec)Deno.serve(()=>new Response(null,{status:503}));else {
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  Deno.serve(createSkuHandler({origin:target.origin,verify:token=>codec.verify(token),rpc:(name,args)=>db.rpc(name,args),readBalance:wallet=>readSo(wallet)}));
 }
}

