from pathlib import Path
from build_reverse import one
import sys
src=Path(sys.argv[1])
stage=Path(sys.argv[2])
release=stage/'releases/member-shop-handoff'
fn=stage/'functions/wallet-shop-handoff'
shop=stage/'functions/wallet-shop'
for d in (release,fn,shop):d.mkdir(parents=True,exist_ok=True)
r=src/'releases/member-shop-handoff'
f=src/'functions/wallet-shop-handoff'
(release/'workspace-session.mjs').write_bytes((r/'workspace-session.mjs').read_bytes())
(shop/'admin-session.mjs').write_bytes((src/'functions/wallet-shop/admin-session.mjs').read_bytes())
s=(r/'shop-handoff.mjs').read_text()
s=one(s,'import {validateMemberClaims}','import {validateMemberClaims,workspaceExpiry}')
s=one(s,' * shopSessions?: {issue:(actor:string,started:number) => PromiseLike<unknown>}|null}} config',
''' * shopSessions?: {issue:(actor:string,started:number) => PromiseLike<unknown>,
 * verify?:(token:string) => PromiseLike<{actor:string,startedAt:number,expiresAt:number}|null>}|null,
 * reverse?: {grant:(wallet:string,started:number) => PromiseLike<string>,
 * verify:(grant:string) => PromiseLike<{wallet?:unknown,started?:unknown}>,
 * member:(wallet:string,started:number,expires:number) => PromiseLike<string>,
 * profile:(wallet:string) => PromiseLike<{status?:unknown,created_at?:unknown,reviewed_at?:unknown}|null>}}} config''')
s=one(s,'shopSessions,now=Date.now','shopSessions,reverse,now=Date.now')
s=one(s,'    return json(200,{wallet:input.wallet,session});','''    const continuation=reverse?await reverse.grant(input.wallet,start):undefined;
    return json(200,{wallet:input.wallet,session,...(continuation?{continuation}:{})});''')
s=one(s,'   return fail(400);\n  }catch', '''   if(reverse&&input.action==="return_issue"&&hasOnly(input,["action","session","continuation"])&&
     typeof input.session==="string"&&input.session.length<=180&&
     typeof input.continuation==="string"&&input.continuation.length<=2048){
    let live,grant;
    try{[live,grant]=await Promise.all([shopSessions.verify?.(input.session),reverse.verify(input.continuation)]);}catch{return fail(401);}
    if(!live||!grant||!isWallet(live.actor)||grant.wallet!==live.actor||grant.started!==live.startedAt||
      !Number.isSafeInteger(live.startedAt)||live.startedAt%1000!==0||!Number.isSafeInteger(live.expiresAt)||
      workspaceExpiry(Math.floor(now()/1000),live.startedAt/1000)===null)return fail(401);
    const expiresAt=Math.min(now()+30000,live.expiresAt,live.startedAt+86400000);
    if(expiresAt<=now())return fail(401);
    const code=hex(crypto.getRandomValues(new Uint8Array(32)));
    const result=await rpc("shop_member_return_issue",{p_wallet:live.actor,p_digest:await digest(code),
      p_started_ms:live.startedAt,p_ends_ms:expiresAt});
    if(result?.error)return fail(503);
    if(result?.data!==true)return fail();
    return json(200,{wallet:live.actor,code,expiresAt});
   }
   if(reverse&&input.action==="return_take"&&hasOnly(input,["action","wallet","code"])&&
     isWallet(input.wallet)&&typeof input.code==="string"&&codePattern.test(input.code)){
    const result=await rpc("shop_member_return_take",{p_wallet:input.wallet,p_digest:await digest(input.code)});
    if(result?.error)return fail(503);
    const start=result?.data;
    if(typeof start!=="number"||!Number.isSafeInteger(start)||start%1000!==0)return fail();
    const profile=await reverse.profile(input.wallet);
    if(!profile||!["approved","paid"].includes(String(profile.status)))return fail();
    const expires=workspaceExpiry(Math.floor(now()/1000),start/1000);
    if(expires===null)return fail();
    const session=await reverse.member(input.wallet,start,expires);
    return json(200,{wallet:input.wallet,registration:{status:profile.status,created_at:profile.created_at,
      reviewed_at:profile.reviewed_at},session,expires_at:expires*1000});
   }
   return fail(400);
  }catch''')
(release/'shop-handoff.mjs').write_text(s)
idx=(f/'index.ts').read_text()
idx=one(idx,'import {jwtVerify}','import {jwtVerify,SignJWT}')
idx=one(idx,'const env=(key:string)', '''import {workspaceIssuer,workspaceScope} from "../../releases/member-shop-handoff/workspace-session.mjs";

const env=(key:string)''')
idx=one(idx,' Deno.serve(createShopHandoff({url,enabled:true,shopSessions,',''' const reverseIssuer="siduo:member-shop-return";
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
 Deno.serve(createShopHandoff({url,enabled:true,shopSessions,reverse,''')
(fn/'index.ts').write_text(idx)
sql=(r/'handoff.sql').read_text().replace("member_shop_handoff","shop_member_return")
sql=sql.replace("-- Stage this table and the functions only after separately approving the handoff test.","-- Apply only to the isolated staging project before enabling reverse continuation.")
sql=sql.replace("p_started_ms bigint)","p_started_ms bigint, p_ends_ms bigint)")
sql=sql.replace("issue(text,text,bigint)","issue(text,text,bigint,bigint)")
sql=sql.replace("p_wallet,p_digest,p_started_ms);","p_wallet,p_digest,p_started_ms,p_ends_ms);")
sql=sql.replace("if p_started_ms is null or p_started_ms>now_ms or p_started_ms<=now_ms-86400000 then return false; end if;",
"""if p_started_ms is null or p_started_ms>now_ms or p_started_ms<=now_ms-86400000 or
  p_ends_ms is null or p_ends_ms<=now_ms or p_ends_ms>now_ms+30000 or
  p_ends_ms>p_started_ms+86400000 then return false; end if;""")
sql=sql.replace("clock_timestamp()+interval '30 seconds'","to_timestamp(p_ends_ms::numeric/1000)")
(release/'return.sql').write_text(sql)
