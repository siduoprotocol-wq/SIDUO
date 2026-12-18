import {createClient} from "npm:@supabase/supabase-js@2.120.0";
import {jwtVerify} from "npm:jose@6.1.0";
import {createAdminSessions} from "../wallet-shop/admin-session.mjs";
import {createShopHandoff,stagingProject,stagingSite} from "../../releases/member-shop-handoff/shop-handoff.mjs";

const env=(key:string)=>Deno.env.get(key);
const url=env("SUPABASE_URL"), service=env("SUPABASE_SERVICE_ROLE_KEY")??env("SB_SECRET_KEY");
const memberSource=env("MEMBER_SESSION_SECRET");
const shopSecret=env("SIDUO_SHOP_MEMBER_SESSION_SECRET")??memberSource;
if(url!==stagingProject||env("SIDUO_MEMBER_SHOP_HANDOFF")!=="enabled"||!service||
   !memberSource||!shopSecret||!/^[a-fA-F0-9]{64}$/.test(memberSource)){
 Deno.serve(()=>new Response(null,{status:403}));
}else{
 const shopSessions=await createAdminSessions(shopSecret,stagingSite,stagingProject,Date.now,"member");
 const key=new TextEncoder().encode(memberSource);
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 Deno.serve(createShopHandoff({url,enabled:true,shopSessions,
  verifyMember:async(session:string)=>(await jwtVerify(session,key,{
   issuer:"siduo:member-status",audience:stagingSite,algorithms:["HS256"],maxTokenAge:1800,
   requiredClaims:["iat","exp","sub","jti"]
  })).payload,
  rpc:(name:string,args:Record<string,unknown>)=>db.rpc(name,args),
 }));
}
