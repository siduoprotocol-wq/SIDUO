// New read-only closed reward interface. Reuses already authorized scoped member DB role.
import postgres from "npm:postgres@3.4.7";
import {createAdminSessions2} from "./existing-member-session.mjs";
import {createRewardMemberClosedHandler} from "./reward-member-closed-handler.mjs";
const endpoint="https://iboscmmfdiqrmahbeeqg.supabase.co",origin="https://siduoprotocol.com",ref="iboscmmfdiqrmahbeeqg";
const login="siduo_mall_member_login_v3",gateway="siduo_mall_member_gateway_v3";
const closed=()=>Response.json({status:"closed",enabled:false,executionAllowed:false},{status:503,headers:{"Cache-Control":"no-store","Access-Control-Allow-Origin":origin}});
async function boot(){
 if(Deno.env.get("SUPABASE_URL")!==endpoint)return closed;
 const sessions=await createAdminSessions2(Deno.env.get("SIDUO_SHOP_MEMBER_SESSION_SECRET")??Deno.env.get("MEMBER_SESSION_SECRET"),origin,endpoint,Date.now,"member");
 if(!sessions)return closed;
 let url;try{
  url=new URL(Deno.env.get("SIDUO_MALL_V3_MEMBER_DB_URL_3DB480094717C9E4CC53619F6F767049")??"");
  const username=decodeURIComponent(url.username),direct=url.hostname==="db."+ref+".supabase.co"&&username===login,pool=url.hostname==="aws-1-ap-southeast-1.pooler.supabase.com"&&username===login+"."+ref;
  if(!["postgres:","postgresql:"].includes(url.protocol)||!(direct||pool)||!url.password||url.pathname!=="/postgres"||!["","5432","6543"].includes(url.port)||url.hash||url.search)return closed;
 }catch{return closed;}
 const sql=postgres(url.toString(),{ssl:{rejectUnauthorized:true},prepare:false,max:1,connect_timeout:5,idle_timeout:15});
 const catalog=new Map([["member_gate_v4",["text"]],["member_order_context_v4",["text","uuid"]]]);
 const rpc=async(n,args)=>{
  const types=catalog.get(n);if(!types||!Array.isArray(args)||args.length!==types.length)throw Error("closed");
  const query="select siduo_mixed_credit_candidate_v4."+n+"("+types.map((t,i)=>"$"+(i+1)+"::"+t).join(",")+") as value";
  return sql.begin(async tx=>{
   const pre=await tx.unsafe("select session_user::text as login,current_user::text as role");
   if(pre.length!==1||pre[0].login!==login||pre[0].role!==login)throw Error("closed");
   await tx.unsafe("set local role "+gateway);
   const post=await tx.unsafe("select session_user::text as login,current_user::text as role,(select (not rolsuper and not rolcreaterole and not rolbypassrls and not rolcanlogin) from pg_roles where rolname=current_user) as scoped");
   if(post.length!==1||post[0].login!==login||post[0].role!==gateway||post[0].scoped!==true)throw Error("closed");
   const r=await tx.unsafe(query,args);if(r.length!==1)throw Error("closed");return r[0].value;
  });
 };
 return createRewardMemberClosedHandler({origin,verifyMember:sessions.verify,rpc});
}
Deno.serve(await boot());
