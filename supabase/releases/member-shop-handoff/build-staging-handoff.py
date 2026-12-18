#!/usr/bin/env python3
"""Patch the reviewed staging versions only. This script never deploys."""
import argparse
import hashlib
import json
import re
from pathlib import Path
from zipfile import ZipFile

BASE_SHA="a1ff3ff2e0fcc17133bcbebc985821665edc63d93b43924ed602c5b8d61a6630"
BALANCE_SHA="e2ae48ba34d7d254cae8b67cfb9c810eb3a835c2215b2cd2fc75f1f991d9868f"
SERVER_SHA="9d150db20470a52ee5d65076108b7543d32ebb40fbd78db811c3c5a9cfdb120c"
STAGE="https://staging.siduoprotocol.com"
PROJECT="https://vzqrbdgdbqfhunuthmiz.supabase.co"
SCOPE="self:registration+referral+member-shop"
STATEMENT="Sign in to SIDUO to view member status, manage personal invites and access the member marketplace, your own storefront and test orders. No transfers or token approvals."
KEY="siduo-stage:member-shop-handoff:v1"
MHTML="portal/member/index.html"
SHTML="portal/shop/index.html"
MEMBER="portal/member/member-overview-20261218.js"
BALANCE="portal/member/member-auto-balance-20261218.js"
SHOP="portal/shop/shop-incoming-fixture-20261218.js"
MNEW="portal/member/member-shop-handoff-20261218.js"
SNEW="portal/shop/shop-member-handoff-20261218.js"

def swap(s, old, new):
    if s.count(old)!=1: raise ValueError(f"Review drift near {old[:75]}")
    return s.replace(old,new,1)

def member_server(raw):
    src=raw.rstrip()+b"\n"
    if hashlib.sha256(src).hexdigest()!=SERVER_SHA:raise ValueError("Review current wallet-member function first")
    s='import {validateMemberClaims,workspaceExpiry,workspaceScope,workspaceIdle} from "./workspace-session.mjs";\n'+src.decode()
    s,n=re.subn(r'jwtVerify\((body\.session|session),\s*key,\s*\{\s*issuer,\s*audience:\s*origin,\s*algorithms:\s*\["HS256"\],\s*maxTokenAge:\s*300,\s*requiredClaims:\s*\["iat",\s*"exp",\s*"sub"\],?\s*}\)',r'verifyScoped(\1,key,origin)',s)
    if n!=4:raise ValueError(f"Review {n} wallet-member validators")
    helper="""async function verifyScoped(token:string,key:Uint8Array,origin:string){
  const verified=await jwtVerify(token,key,{issuer,audience:origin,algorithms:["HS256"],
     maxTokenAge:workspaceIdle,requiredClaims:["iat","exp","sub"]});
  if(!validateMemberClaims(verified.payload,Math.floor(Date.now()/1000),{allowLegacy:true}))throw Error("INVALID_SESSION");
  return verified;
}
async function signWorkspace(wallet:string,key:Uint8Array,origin:string,started:number){
  const now=Math.floor(Date.now()/1000), expiry=workspaceExpiry(now,started);
  if(expiry===null)throw Error("EXPIRED_WORKSPACE");
  const token=await new SignJWT({scope:workspaceScope,started_at:started})
    .setProtectedHeader({alg:"HS256",typ:"JWT"}).setIssuer(issuer).setAudience(origin)
    .setSubject(wallet).setIssuedAt(now).setExpirationTime(expiry).setJti(crypto.randomUUID()).sign(key);
  return {token,expiry};
}

"""
    s=swap(s,'export async function handleMember',helper+'export async function handleMember')
    s=swap(s,'    let expires: number;','    let expires: number;\n    let renewed=false;')
    s=swap(s,'const walletPattern =',
          f'const handoffScope = {json.dumps(SCOPE)};\nconst handoffStatement = {json.dumps(STATEMENT)};\nconst walletPattern =')
    assert s.count('payload.scope!==statusScope&&payload.scope!==referralScope')==1
    s=s.replace('payload.scope!==statusScope&&payload.scope!==referralScope',
                'payload.scope!==statusScope&&payload.scope!==referralScope&&payload.scope!==handoffScope')
    s=swap(s,'payload.scope !== referralScope || !payload.sub',
          '(payload.scope !== referralScope && payload.scope !== handoffScope) || !payload.sub')
    s=swap(s,'payload.scope !== statusScope && payload.scope !== referralScope)',
          'payload.scope !== statusScope && payload.scope !== referralScope && payload.scope !== handoffScope)')
    s=swap(s,'    const scopedLogin = body.action === "login_with_referrals";',
          f'''    const handoffLogin = body.action === "login_member_workspace";
    if (handoffLogin && (origin !== "{STAGE}" || url !== "{PROJECT}" ||
      Deno.env.get("SIDUO_MEMBER_SHOP_HANDOFF") !== "enabled")) return fail(403);
    const scopedLogin = body.action === "login_with_referrals" || handoffLogin;''')
    s=swap(s,'scopedLogin ? data.message.replace(legacyStatement,referralStatement) : data.message',
          'scopedLogin ? data.message.replace(legacyStatement,handoffLogin ? handoffStatement : referralStatement) : data.message')
    s=swap(s,'      session = await new SignJWT({ scope: scopedLogin ? referralScope : statusScope })',
"""      if(handoffLogin){
        const issued=await signWorkspace(wallet,key,origin,expires-300);
        session=issued.token;expires=issued.expiry;
      }else session = await new SignJWT({ scope: scopedLogin ? referralScope : statusScope })""")
    s=swap(s,'        expires = payload.exp;',
"""        expires = payload.exp;
        if(payload.scope===handoffScope){
          if(typeof payload.started_at!=="number")return fail(401);
          const issued=await signWorkspace(wallet,key,origin,payload.started_at);
          session=issued.token;expires=issued.expiry;renewed=true;
        }""")
    return swap(s,'...(isLogin ? { session } : {})','...(isLogin || renewed ? { session } : {})')

def member_client(s):
    if STAGE not in s or PROJECT not in s:raise ValueError("Expected isolated member build")
    s=swap(s,'  const referralStatement = "Sign in to SIDUO to view your status and create personal invitation links during this session. No transfers or token approvals.";',
             f'  const referralStatement = {json.dumps(STATEMENT)};')
    s=swap(s,'action:"login_with_referrals"', 'action:"login_member_workspace"')
    s=swap(s,'        session = result.session;\n        token = "";\n        deadline = Math.min(Date.now()+300000,result.expires_at);\n        timer = setTimeout(expired,deadline-Date.now());',
        '        installWorkspaceSession(result);\n        token = "";')
    if 'void readBalance();' in s:
        s=swap(s,'id===version&&secret===session&&wallet===address&&balanceRead===controller',
                  'id===version&&Boolean(session)&&wallet===address&&balanceRead===controller')
        s=swap(s,'if(error.status===401)return expired();',
                  'if(error.status===401&&secret===session)return expired();')
    s=swap(s,'        if (id === version) display(data);',
        '        if (id === version) {display(data);if(data.session)installWorkspaceSession(data);}')
    s=swap(s,'  function clear(message) {','  function clear(message, preserveHandoff=false) {')
    s=swap(s,'  window.addEventListener("pagehide", () => clear("请重新登录。"));',
        '  let handingOff=false;\n  window.addEventListener("pagehide",()=>{clear("请重新登录。",handingOff);handingOff=false;});')
    renew="""  let renewing=null,lastRenewed=0;
  function installWorkspaceSession(data){
    const now=Date.now();
    if(typeof data?.session!=="string"||!data.session||data.session.length>2048||
       !Number.isSafeInteger(data.expires_at)||data.expires_at<=now||data.expires_at>now+1805000)
      throw Error("SESSION");
    session=data.session;deadline=data.expires_at;lastRenewed=now;
    clearTimeout(timer);timer=setTimeout(expired,deadline-now);
  }
  async function renewWorkspaceOnActivity(){
    if(!session||renewing||Date.now()-lastRenewed<60000)return;
    if(Date.now()>=deadline)return expired();
    const original=session,id=version,ticket={};
    renewing=ticket;lastRenewed=Date.now();
    try{
      await check(id);
      const data=await post("wallet-member",{action:"status",session:original});
      await check(id);
      if(id!==version||session!==original||data.wallet!==address||!data.session)return;
      display(data);installWorkspaceSession(data);render();
    }catch(e){
      if(id===version&&session===original&&(e.status===401||e.message==="wallet"))expired();
    }finally{if(renewing===ticket)renewing=null;}
  }
  for(const event of ["pointerdown","keydown"])
    document.addEventListener(event,ev=>{if(ev.isTrusted&&document.visibilityState==="visible")void renewWorkspaceOnActivity();});
"""
    s=swap(s,'  async function update(signingIn) {',renew+'  async function update(signingIn) {')
    block='''  const shopHandoffKey="@@KEY@@";
  let handoffBusy=false;
  for(const link of document.querySelectorAll('a[href="../shop/"]'))link.onclick=async event=>{
    if(link.target==="_blank"||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    if(!session||!eligible||Date.now()>=deadline)return;
    event.preventDefault();
    if(handoffBusy)return;
    handoffBusy=true;
    const id=version, prior=session, actor=address;
    try {
      await check(id);
      const result=await post("wallet-shop-handoff",{action:"issue",session:prior});
      await check(id);
      if(id!==version||!session||address!==actor||!eligible||Date.now()>=deadline)return;
      if(result.wallet!==actor||typeof result.code!=="string"||!/^[0-9a-f]{64}$/.test(result.code)||
         !Number.isSafeInteger(result.expiresAt)||result.expiresAt<=Date.now()||
         result.expiresAt>Date.now()+31000)throw Error("HANDOFF");
      sessionStorage.setItem(shopHandoffKey,JSON.stringify(result));
      handingOff=true;
      try{location.assign("../shop/");}catch(error){handingOff=false;sessionStorage.removeItem(shopHandoffKey);throw error;}
    }catch{
      if(id===version&&session===prior)say("暂时不能沿用本次登录；可以选择下方的单独商城登录。");
    }finally{handoffBusy=false;}
  };
'''.replace("@@KEY@@",KEY)
    s=swap(s,'  el("reviewLock").hidden = true;',block+'  el("reviewLock").hidden = true;')
    return swap(s,'  function clear(message, preserveHandoff=false) {','  function clear(message, preserveHandoff=false) {\n    renewing=null;\n    if(!preserveHandoff)try{sessionStorage.removeItem("'+KEY+'");}catch{}')

def shop_client(s):
    if STAGE not in s or PROJECT not in s:raise ValueError("Expected isolated shop build")
    block=''' async function resumeMemberHandoff(){
  if(adminMode||storeRoute||shopSession)return false;
  if(handoffInFlight)return true;
  let pending=null;
  try{pending=JSON.parse(sessionStorage.getItem(shopHandoffKey)||"null");}catch{}
  if(!pending)return false;
  const selected=wallets?.current();
  if(!selected){note("请选择刚才登录会员中心的钱包，然后点进入会员商城。");return true;}
  try{sessionStorage.removeItem(shopHandoffKey);}catch{return true;}
  handoffInFlight=true;
  const start=version;
  const current=()=>start===version&&wallets.current()===selected&&!shopSession;
  try{
   if(typeof pending.wallet!=="string"||!/^0x[a-f0-9]{40}$/.test(pending.wallet)||
      typeof pending.code!=="string"||!/^[0-9a-f]{64}$/.test(pending.code)||
      !Number.isSafeInteger(pending.expiresAt)||pending.expiresAt<=Date.now())throw Error();
   bind(selected);
   const verify=async()=>{
    const [accounts,chain]=await Promise.all([selected.request({method:"eth_accounts"}),selected.request({method:"eth_chainId"})]);
    if(!current()||accounts?.[0]?.toLowerCase()!==pending.wallet||chain!=="0x38")throw Error();
   };
   await verify();
   const response=await fetch(config.endpoint+"/functions/v1/wallet-shop-handoff",{
    method:"POST",cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(8000),
    headers:{"Content-Type":"application/json",apikey:config.publishableKey},
    body:JSON.stringify({action:"take",wallet:pending.wallet,code:pending.code})
   });
   if(!response.ok)throw Error();
   const reply=await response.json();
   await verify();
   const now=Date.now(),token=reply.session?.token,expiresAt=reply.session?.expiresAt;
   if(reply.wallet!==pending.wallet||typeof token!=="string"||token.length<100||token.length>180||
      !Number.isSafeInteger(expiresAt)||expiresAt<=now||expiresAt>now+1860000)throw Error();
   shopSession={token,expiresAt,address:pending.wallet,role:"member"};
   const keep=shopSession;
   sessionTimer=setTimeout(()=>{if(shopSession===keep)reset("商城登录已过期，请重新签名登录。");},expiresAt-now);
   await act("member_dashboard",[],d=>renderDashboard(d,false));
  }catch{
   if(start===version)note("本次登录接力未完成。确认钱包和网络后，可再点一次以单独登录商城。");
  }finally{handoffInFlight=false;}
  return true;
 }
 let handoffInFlight=false;
 const shopHandoffKey="@@KEY@@";
'''.replace("@@KEY@@",KEY)
    return swap(s,' async function openMember(){\n  if(adminMode)return;',
                block+' async function openMember(){\n  if(adminMode)return;\n  if(await resumeMemberHandoff())return;')

def build(src,out):
    sha=hashlib.sha256(src.read_bytes()).hexdigest()
    if sha not in {BASE_SHA,BALANCE_SHA} or out.exists():raise ValueError("Expected pinned staging ZIP and a fresh output")
    member=BALANCE if sha==BALANCE_SHA else MEMBER
    with ZipFile(src) as z:
        names=z.namelist()
        if len(set(names))!=len(names) or {MNEW,SNEW}&set(names):raise ValueError("Duplicate asset")
        mh=swap(z.read(MHTML).decode(),"./"+Path(member).name,"./"+Path(MNEW).name)
        mh=swap(mh,'<p class="note">登录有效期为 5 分钟。',
                '<p class="note"><a href="../shop/" target="_blank" rel="noopener">单独登录商城</a></p>\n        <p class="note">闲置 30 分钟或登录满 24 小时后需重新签名；持续操作会续期。')
        sh=swap(z.read(SHTML).decode(),"./"+Path(SHOP).name,"./"+Path(SNEW).name)
        add={MNEW:member_client(z.read(member).decode()),SNEW:shop_client(z.read(SHOP).decode())}
        with ZipFile(out,"x") as w:
            for f in z.infolist():
                w.writestr(f,{MHTML:mh,SHTML:sh}[f.filename].encode() if f.filename in (MHTML,SHTML) else z.read(f))
            for n,data in add.items():w.writestr(n,data.encode())

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("source",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--server",action="store_true")
    args=p.parse_args()
    if args.server:
        if args.output.exists():raise ValueError("Choose a fresh output")
        args.output.write_text(member_server(args.source.read_bytes()))
    else:build(args.source,args.output)
