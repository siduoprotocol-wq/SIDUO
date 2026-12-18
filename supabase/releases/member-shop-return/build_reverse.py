from pathlib import Path
from zipfile import ZipFile
from copy import copy
import argparse,hashlib,re

BASE='483d006e5c1d13330b3ebe551c68bd6db60e268a3c3042ef1d86dfd49edde21f'
MEMOLD='portal/member/member-wallet-reuse-20261218.js'
MEMNEW='portal/member/member-reverse-handoff-20261218.js'
SHOPOLD='portal/shop/shop-wallet-reuse-20261218.js'
SHOPNEW='portal/shop/shop-reverse-handoff-20261218.js'

def one(s,a,b):
    if s.count(a)!=1:raise ValueError(f'Unexpected source near {a[:90]}')
    return s.replace(a,b,1)

def shop(s):
    s=one(s,' function leave(){clearTimeout(sessionTimer);sessionTimer=undefined;shopSession=undefined;}',
        ' const returnKey="siduo-stage:shop-member-return:v1";\n let returnGrant=null,deliberateReturn=false;\n function leave(){clearTimeout(sessionTimer);sessionTimer=undefined;shopSession=undefined;returnGrant=null;if(!deliberateReturn)try{sessionStorage.removeItem(returnKey);}catch{}}')
    s=one(s,'   shopSession={token,expiresAt,address:pending.wallet,role:"member"};',
        '''   shopSession={token,expiresAt,address:pending.wallet,role:"member"};
   returnGrant=typeof reply.continuation==="string"&&reply.continuation.length<=2048&&reply.continuation?reply.continuation:null;''')
    return one(s,' queueResume();\n showCurrentView();', ''' let returning=false;
 const backLink=document.querySelector('header a[href="../member/"]');
 if(backLink)backLink.onclick=async event=>{
  if(event.button!==0||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||backLink.target==="_blank")return;
  if(adminMode||storeRoute||shopSession?.role!=="member"||!returnGrant||!provider||Date.now()>=shopSession.expiresAt)return;
  event.preventDefault();if(returning)return;
  returning=true;
  const id=version,source=shopSession,selected=provider,proof=returnGrant;
  const current=()=>id===version&&source===shopSession&&selected===provider&&selected===wallets.current()&&
    proof===returnGrant&&Date.now()<source.expiresAt;
  const verify=async()=>{
   const [accounts,chain]=await Promise.all([selected.request({method:"eth_accounts"}),selected.request({method:"eth_chainId"})]);
   if(!current()||accounts?.[0]?.toLowerCase()!==source.address||chain!=="0x38")throw Error("wallet");
  };
  try{
   await verify();
   const response=await fetch(config.endpoint+"/functions/v1/wallet-shop-handoff",{
    method:"POST",headers:{"Content-Type":"application/json",apikey:config.publishableKey},
    cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(8000),
    body:JSON.stringify({action:"return_issue",session:source.token,continuation:proof})});
   if(!response.ok)throw Error("return");
   const data=await response.json();await verify();
   if(data.wallet!==source.address||!/^[0-9a-f]{64}$/.test(data.code??"")||
      !Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now()||data.expiresAt>Date.now()+31000)throw Error("return");
   sessionStorage.setItem(returnKey,JSON.stringify({wallet:data.wallet,code:data.code,expiresAt:data.expiresAt,walletHint:wallets.hintFor?.(selected)??null}));
   deliberateReturn=true;
   try{location.assign("../member/");}catch(e){deliberateReturn=false;sessionStorage.removeItem(returnKey);throw e;}
  }catch{
   if(id===version)note("暂不能沿用商城登录。可点击下面的单独登录入口。");
  }finally{returning=false;}
 };
 window.addEventListener("pagehide",()=>{if(shopSession)reset("请重新登录。");deliberateReturn=false;});
 queueResume();
 showCurrentView();''')

def member(s):
    s=one(s,'  function walletChoices(){','''  let returnTimer,returningFromShop=false;
  function walletChoices(){''')
    s=one(s,'''    el("memberWalletMissing").hidden=Boolean(wallets?.hasChoices());
    render();''','''    el("memberWalletMissing").hidden=Boolean(wallets?.hasChoices());
    render();
    clearTimeout(returnTimer);
    returnTimer=setTimeout(()=>void resumeFromShop(),400);''')
    s=one(s,'    renewing=null;','''    renewing=null;
    try{sessionStorage.removeItem("siduo-stage:shop-member-return:v1");}catch{}''')
    return one(s,'  el("reviewLock").hidden = true;', '''  async function resumeFromShop(){
    if(returningFromShop||busy||session)return;
    const key="siduo-stage:shop-member-return:v1";
    let data;
    try{data=JSON.parse(sessionStorage.getItem(key)||"null");}catch{return;}
    if(!data)return;
    const discard=()=>{try{sessionStorage.removeItem(key);}catch{}};
    if(typeof data.wallet!=="string"||!/^0x[a-f0-9]{40}$/.test(data.wallet)||
       typeof data.code!=="string"||!/^[0-9a-f]{64}$/.test(data.code)||
       !Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now()||data.expiresAt>Date.now()+31000){
      discard();return;
    }
    const chosen=wallets?.current(), hint=typeof data.walletHint==="string"&&data.walletHint?data.walletHint:null;
    const matched=hint&&(chosen?(wallets.hintFor?.(chosen)===hint?chosen:null):wallets?.matchHint?.(hint));
    if(!matched){
      say("未识别到原钱包，可解锁后稍候，或单独登录。");return;
    }
    returningFromShop=true;
    const id=version;
    try{
      if(!chosen&&!wallets.chooseKnown?.(matched,data.walletHint))return;
      if(id!==version||session||busy||wallets.current()!==matched)return;
      provider=matched;address=data.wallet;
      for(const event of ["accountsChanged","chainChanged","disconnect"])provider.on?.(event,changed);
      busy=true;render();
      await check(id);
      if(id!==version||data.expiresAt<=Date.now())throw Error("return");
      sessionStorage.removeItem(key);
      const result=await post("wallet-shop-handoff",{action:"return_take",wallet:data.wallet,code:data.code},AbortSignal.timeout(8000));
      await check(id);
      if(id!==version||result.wallet!==address||!["approved","paid"].includes(result.registration?.status))throw Error("return");
      display(result);installWorkspaceSession(result);token="";
      void readBalance();
    }catch{
      if(id===version){discard();clear("未能沿用商城登录，请在此页重新登录。");}
    }finally{
      returningFromShop=false;
      if(id===version){busy=false;render();}
    }
  }
  window.addEventListener("pageshow",()=>void resumeFromShop());
  el("reviewLock").hidden = true;''')

def build(src,out,reference=None):
    if out.exists():
        raise ValueError("Choose a fresh output")
    if hashlib.sha256(src.read_bytes()).hexdigest()!=BASE and reference is None:
        raise ValueError("Use reviewed stage baseline or pass a pinned reference")
    if reference is not None:
        if hashlib.sha256(reference.read_bytes()).hexdigest()!=BASE:
            raise ValueError("Reference must be the reviewed pinned wallet baseline")
        with ZipFile(reference) as base,ZipFile(src) as changes:
            old=set(base.namelist()); new=set(changes.namelist())
            if len(new)!=len(changes.namelist()) or old-new or any(
                not re.fullmatch(r"portal/shop/shop-[a-z0-9-]+\.(js|css)",n) for n in new-old):
                raise ValueError("Unexpected alternate shop-only overlay")
            if {n for n in old if base.read(n)!=changes.read(n)} - {"portal/shop/index.html"}:
                raise ValueError("Reference variation must only change shop page HTML")
    with ZipFile(src) as a:
        page=a.read("portal/shop/index.html").decode()
        script_ref=re.findall(r'<script src="\./(shop-[a-z0-9-]+\.js)" defer>',page)
        if len(script_ref)!=1:
            raise ValueError("A single stage shop script is required")
        shop_entry="portal/shop/"+script_ref[0]
        memberjs=member(a.read(MEMOLD).decode()); shopjs=shop(a.read(shop_entry).decode())
        memberhtml=one(a.read("portal/member/index.html").decode(),Path(MEMOLD).name,Path(MEMNEW).name)
        shophtml=one(page,Path(shop_entry).name,Path(SHOPNEW).name)
        shophtml=one(shophtml,'← 返回会员中心</a></p>','← 返回会员中心</a> · <a href="../member/" target="_self" style="color:inherit">单独登录会员中心</a></p>')
        updates={"portal/member/index.html":memberhtml,"portal/shop/index.html":shophtml}
        with ZipFile(out,"x") as b:
            for i in a.infolist():b.writestr(copy(i),updates[i.filename].encode() if i.filename in updates else a.read(i))
            b.writestr(MEMNEW,memberjs.encode());b.writestr(SHOPNEW,shopjs.encode())
if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("source",type=Path)
    parser.add_argument("output",type=Path)
    parser.add_argument("--reference",type=Path,help="Pinned wallet baseline for a compatible shop UI overlay")
    a=parser.parse_args()
    build(a.source,a.output,a.reference)
