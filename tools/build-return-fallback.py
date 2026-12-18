#!/usr/bin/env python3
"""Hide the normal return-login fallback until staging handoff actually fails."""
from pathlib import Path
from zipfile import ZipFile
from hashlib import sha256
from copy import copy
import sys

BASE="43dd63b8b2e136019b7c7296248d2331e71a8754e1655ca62e74384977c40269"
HTML="portal/shop/index.html"
OLD="portal/shop/shop-reverse-handoff-20261218.js"
NEW="portal/shop/shop-return-fallback-20261219.js"

def one(s,a,b):
    if s.count(a)!=1:raise ValueError("Unexpected source near "+a[:80])
    return s.replace(a,b,1)

def html(h):
    h=one(h,Path(OLD).name,Path(NEW).name)
    return one(h,'← 返回会员中心</a> · <a href="../member/" target="_self" style="color:inherit">单独登录会员中心</a>',
               '← 返回会员中心</a><span id="member-return-fallback" hidden> · <a id="member-return-login" href="../member/" style="color:inherit">重新登录</a></span>')

def js(s):
    s=one(s,' const backLink=document.querySelector(\'header a[href="../member/"]\');',
''' const backLink=document.querySelector('header a[href="../member/"]');
 const returnFallback=el("member-return-fallback");
 function showReturnFallback(){
   returnFallback.hidden=false;
   note("无法沿用这次登录。你可以点页面上方的「重新登录」。");
   el("member-return-login").focus();
 }''')
    s=one(s,'  if(adminMode||storeRoute||shopSession?.role!=="member"||!returnGrant||!provider||Date.now()>=shopSession.expiresAt)return;\n  event.preventDefault();if(returning)return;',
'''  if(adminMode||storeRoute||shopSession?.role!=="member"||!returnGrant)return;
  event.preventDefault();if(returning)return;
  returnFallback.hidden=true;
  if(!provider||Date.now()>=shopSession.expiresAt){showReturnFallback();return;}''')
    s=one(s,'   if(id===version)note("暂不能沿用商城登录。可点击下面的单独登录入口。");',
            '   if(id===version)showReturnFallback();')
    return one(s,'if(!deliberateReturn)try{sessionStorage.removeItem(returnKey);}catch{}}',
        'if(!deliberateReturn)try{sessionStorage.removeItem(returnKey);}catch{}el("member-return-fallback").hidden=true;}')

def build(src,out):
    if sha256(src.read_bytes()).hexdigest()!=BASE or out.exists():
        raise ValueError("Expected current combined staging baseline and fresh output")
    with ZipFile(src) as a:
        old=a.read(OLD).decode()
        if "https://staging.siduoprotocol.com" not in old or "https://siduoprotocol.com" in old:
            raise ValueError("Stage only")
        if NEW in a.namelist() or len(a.namelist())!=len(set(a.namelist())):raise ValueError("Duplicate assets")
        x,y=html(a.read(HTML).decode()),js(old)
        with ZipFile(out,"x") as b:
            for f in a.infolist():b.writestr(copy(f),x.encode() if f.filename==HTML else a.read(f))
            b.writestr(NEW,y.encode())

if __name__=="__main__":build(Path(sys.argv[1]),Path(sys.argv[2]))
