import {createClient} from "jsr:@supabase/supabase-js@2.120.0";
import {createAdminSessions} from "./admin-session.mjs";
import {shopPilotTarget} from "./target.mjs";
import {createRecipientCrypto} from "./recipient-crypto.mjs";
import {createPhoneRecipientHandler} from "./handler.mjs";
const CLOSED_BUILD=false; // Setup-only candidate; no checkout or recipient operations.
const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??Deno.env.get("SB_SECRET_KEY");
const target=shopPilotTarget(url,Deno.env.get("SIDUO_MEMBER_SHOP_PILOT"));
// The additional feature switch and independent encryption key are mandatory.
// The existing database gates are still authoritative.
if(CLOSED_BUILD||!target||!url||!key||Deno.env.get("SIDUO_PHONE_PILOT_SETUP_V1")!=="enabled")Deno.serve(()=>new Response(null,{status:503,headers:{"Cache-Control":"no-store"}}));
else {
 const [member,admin,cryptoBox]=await Promise.all([
 createAdminSessions(Deno.env.get("SIDUO_SHOP_MEMBER_SESSION_SECRET")??Deno.env.get("MEMBER_SESSION_SECRET"),target.origin,target.endpoint,Date.now,"member"),
 createAdminSessions(Deno.env.get("SIDUO_SHOP_ADMIN_SESSION_SECRET")??Deno.env.get("MEMBER_SESSION_SECRET"),target.origin,target.endpoint,Date.now,"admin"),
 createRecipientCrypto(Deno.env.get("SIDUO_ORDER_RECIPIENT_KEY_V1"),url)
 ]).catch(()=>[null,null,null]);
 if(!member||!admin||!cryptoBox)Deno.serve(()=>new Response(null,{status:503,headers:{"Cache-Control":"no-store"}}));
 else {
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 Deno.serve(createPhoneRecipientHandler({origin:target.origin,verifyMember:(t:string)=>member.verify(t),verifyAdmin:(t:string)=>admin.verify(t),rpc:(name:string,args:Record<string,unknown>)=>db.rpc(name,args),cryptoBox}));
 }
}
