import {createClient} from "npm:@supabase/supabase-js@2.120.0";
import {jwtVerify,SignJWT} from "npm:jose@6.1.0";
import {createAdminSessions} from "../wallet-shop/admin-session.mjs";
import {createShopHandoff,stagingProject,stagingSite} from "../../releases/member-shop-handoff/shop-handoff.mjs";

import {workspaceIssuer,workspaceScope} from "../../releases/member-shop-handoff/workspace-session.mjs";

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
 const reverseIssuer="siduo:member-shop-return";
 const reverseScope="self:member-shop-return";
 const reverse=env("SIDUO_SHOP_MEMBER_RETURN")==="enabled"?{
  async grant(wallet:string,started:number){
   return await new SignJWT({scope:reverseScope,started_ms:started}).setProtectedHeader({alg:"HS256",typ:"JWT"})
    .setIssuer(reverseIssuer).setAudience(stagingSite).setSubject(wallet).setIssuedAt().setJti(crypto.randomUUID())
    .setExpirationTime(started/1000+86400).sign(key);
  },
  async verify(token:string){
   const {payload:p}=await jwtVerify(token,key,{issuer:reverseIssuer,audience:stagingSite,algorithms:["HS256"],
     requiredClaims:["iat","exp","sub","jti"],maxTokenAge:86400});
   if(p.scope!==reverseScope||typeof p.started_ms!=="number"||p.exp!==p.started_ms/1000+86400)throw Error("SCOPE");
   return {wallet:p.sub,started:p.started_ms};
  },
  async member(wallet:string,started:number,expires:number){
   return await new SignJWT({scope:workspaceScope,started_at:started/1000}).setProtectedHeader({alg:"HS256",typ:"JWT"})
    .setIssuer(workspaceIssuer).setAudience(stagingSite).setSubject(wallet).setIssuedAt().setJti(crypto.randomUUID())
    .setExpirationTime(expires).sign(key);
  },
  async profile(wallet:string){
   const found=await db.from("registrations").select("status,created_at,reviewed_at")
     .eq("wallet_address",wallet).eq("chain_id",56).maybeSingle();
   if(found.error)throw Error("PROFILE");
   return found.data;
  }
 }:undefined;
 Deno.serve(createShopHandoff({url,enabled:true,shopSessions,reverse,
  verifyMember:async(session:string)=>(await jwtVerify(session,key,{
   issuer:"siduo:member-status",audience:stagingSite,algorithms:["HS256"],maxTokenAge:1800,
   requiredClaims:["iat","exp","sub","jti"]
  })).payload,
  rpc:(name:string,args:Record<string,unknown>)=>db.rpc(name,args),
 }));
}
