#!/usr/bin/env python3
"""Build the staging front-end-only wallet reuse update over the accepted sign-in build."""
from pathlib import Path
from zipfile import ZipFile
from hashlib import sha256
from copy import copy
import sys

BASE="d468495b94ceb94481cffea745a0eb256a640c5f331e920771435472bf5c264e"
P="wallet-picker-phone-20261218.js"
M="portal/member/member-shop-handoff-20261218.js"
S="portal/shop/shop-member-handoff-20261218.js"
P2="wallet-picker-member-reuse-20261218.js"
M2="portal/member/member-wallet-reuse-20261218.js"
S2="portal/shop/shop-wallet-reuse-20261218.js"

def need(s,a,b):
    if s.count(a)!=1:raise ValueError(f"Review baseline drift near {a[:70]}")
    return s.replace(a,b,1)

def picker(s):
    s=need(s,'    let serial=0;', '''    let serial=0;
    const hints=new Map(), conflicting=new Set();
    function remember(provider,hint,preferred){
      if(!hint||conflicting.has(provider))return;
      const prior=hints.get(provider);
      if(preferred&&prior?.startsWith("eip:")&&prior!==hint){
        conflicting.add(provider);hints.delete(provider);return;
      }
      if(preferred||!prior)hints.set(provider,hint);
    }''')
    s=need(s,'    function add(provider,name,preferred) {','    function add(provider,name,preferred,hint) {')
    s=need(s,'      const previous=choices.get(provider);','      const previous=choices.get(provider);\n      if(previous||providers.size<24)remember(provider,hint,preferred);')
    s=need(s,'      try { if (event?.detail) add(event.detail.provider,event.detail.info?.name,true); } catch { /* ignore malformed metadata */ }',
'''      try {
        if(event?.detail){
          const info=event.detail.info, rdns=info?.rdns;
          const hint=typeof rdns==="string"&&/^[a-z0-9-]+(?:\\.[a-z0-9-]+)+$/i.test(rdns)&&rdns.length<=100?
                         "eip:"+rdns.toLowerCase():null;
          add(event.detail.provider,info?.name,true,hint);
        }
      } catch { /* ignore malformed metadata */ }''')
    s=need(s,'add(window.trustwallet?.ethereum,"Trust Wallet",false);','add(window.trustwallet?.ethereum,"Trust Wallet",false,"legacy:trust");')
    s=need(s,'if (!legacy.length) add(fallback,"浏览器默认钱包 / Default browser wallet",false);',
           'if (!legacy.length) add(fallback,"浏览器默认钱包 / Default browser wallet",false,"legacy:default");')
    return need(s,'    return Object.freeze({current:()=>providers.get(select.value),hasChoices:()=>providers.size>0,discover});',
'''    function matchHint(hint){
      const current=providers.get(select.value);
      if(current)return null; // A user choice always takes precedence over automatic reuse.
      if(typeof hint!=="string"||!hint||hint.length>104)return null;
      const matches=[...hints].filter(([provider,key])=>key===hint&&!conflicting.has(provider));
      if(matches.length!==1)return null;
      if(hint==="legacy:default"&&providers.size!==1)return null;
      return matches[0][0];
    }
    function chooseKnown(provider,hint){
      if(matchHint(hint)!==provider)return false;
      const option=choices.get(provider);
      if(!option)return false;
      select.value=option.value;
      return providers.get(select.value)===provider;
    }
    return Object.freeze({current:()=>providers.get(select.value),hasChoices:()=>providers.size>0,discover,
      hintFor:provider=>hints.get(provider)??null,matchHint,chooseKnown});''')

def member(s):
    return need(s,'sessionStorage.setItem(shopHandoffKey,JSON.stringify(result));',
                   'sessionStorage.setItem(shopHandoffKey,JSON.stringify({...result,walletHint:wallets?.hintFor?.(provider)??null}));')

def shop(s):
    s=need(s,'const wallets=window.SIDUOWalletPicker?.create(el("walletPicker"),()=>{bind(undefined);reset();});',
             'let resumeTimer;\n const wallets=window.SIDUOWalletPicker?.create(el("walletPicker"),()=>{bind(undefined);reset();},queueResume);')
    s=need(s,' async function resumeMemberHandoff(){',''' function readHandoff(){
  try{return JSON.parse(sessionStorage.getItem(shopHandoffKey)||"null");}catch{return null;}
 }
 function queueResume(){
  clearTimeout(resumeTimer);
  resumeTimer=setTimeout(()=>{if(adminMode||storeRoute||shopSession||handoffInFlight)return;
   if(readHandoff())void resumeMemberHandoff(true);},400);
 }
 async function resumeMemberHandoff(automatic=false){''')
    start='''  let pending=null;
  try{pending=JSON.parse(sessionStorage.getItem(shopHandoffKey)||"null");}catch{}
  if(!pending)return false;
  const selected=wallets?.current();
  if(!selected){note("请选择刚才登录会员中心的钱包，然后点进入会员商城。");return true;}
  try{sessionStorage.removeItem(shopHandoffKey);}catch{return true;}
  handoffInFlight=true;
  const start=version;
  const current=()=>start===version&&wallets.current()===selected&&!shopSession;
  try{'''
    finish='''  const pending=readHandoff();
  if(!pending)return false;
  if(!Number.isSafeInteger(pending.expiresAt)||pending.expiresAt<=Date.now()){
    try{sessionStorage.removeItem(shopHandoffKey);}catch{}
    note("登录接力已过期，可以从会员中心重进，或单独登录商城。");
    return true;
  }
  const chosen=wallets?.current();
  const selected=chosen??wallets?.matchHint?.(pending.walletHint);
  if(!selected){
    if(!automatic)note("请选刚才登录会员中心的钱包，然后点进入商城。");
    return true;
  }
  handoffInFlight=true;
  const start=version;
  let chosenHere=Boolean(chosen), spent=false;
  const current=()=>start===version&&!shopSession&&
    (chosenHere?wallets.current()===selected:!wallets.current()&&wallets.matchHint?.(pending.walletHint)===selected);
  try{'''
    s=need(s,start,finish)
    s=need(s,'''   bind(selected);
   const verify=async()=>{''','''   const verify=async()=>{''')
    s=need(s,'''   await verify();
   const response=await fetch(config.endpoint+"/functions/v1/wallet-shop-handoff"''',
'''   await verify();
   if(!chosenHere){
    if(!wallets.chooseKnown?.(selected,pending.walletHint))throw Error();
    chosenHere=true;
   }
   bind(selected);
   // A signed-in wallet was established before consuming the short-lived code.
   sessionStorage.removeItem(shopHandoffKey);spent=true;
   const response=await fetch(config.endpoint+"/functions/v1/wallet-shop-handoff"''')
    s=need(s,'''   if(start===version)note("本次登录接力未完成。确认钱包和网络后，可再点一次以单独登录商城。");''',
'''   if(start===version){
    if(!spent&&pending.expiresAt<=Date.now())try{sessionStorage.removeItem(shopHandoffKey);}catch{}
    note(spent?"本次登录接力未完成，可选择单独登录商城。":"请解锁刚才的钱包并确认账户与 BNB Smart Chain 网络。");
   }''')
    return need(s,' showCurrentView();busyUI(false);note(adminMode?', ' queueResume();\n showCurrentView();busyUI(false);note(adminMode?')

def build(src,out):
    if sha256(src.read_bytes()).hexdigest()!=BASE or out.exists():raise ValueError("Pin the current staging release and choose a fresh output")
    with ZipFile(src) as a,ZipFile(out,"x") as b:
        names=a.namelist()
        if len(set(names))!=len(names) or set([P2,M2,S2])&set(names):raise ValueError("duplicate assets")
        changes={}
        for f,old,new in [("portal/member/index.html",M,M2),("portal/shop/index.html",S,S2)]:
            text=need(a.read(f).decode(),P,P2)
            changes[f]=need(text,Path(old).name,Path(new).name)
        for f in a.infolist():b.writestr(copy(f),changes[f.filename].encode() if f.filename in changes else a.read(f))
        for old,new,transform in [(P,P2,picker),(M,M2,member),(S,S2,shop)]:
            b.writestr(new,transform(a.read(old).decode()).encode())

if __name__=="__main__":build(Path(sys.argv[1]),Path(sys.argv[2]))
