#!/usr/bin/env python3
"""Move staging member SO fixtures behind their own in-page entry. No payment changes."""
from copy import copy
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile
import sys

BASE="43dd63b8b2e136019b7c7296248d2331e71a8754e1655ca62e74384977c40269"
HTML="portal/shop/index.html"
OLD="portal/shop/shop-reverse-handoff-20261218.js"
NEW="portal/shop/shop-receipts-nav-20261219.js"
CSS="portal/shop/shop-receipts-nav-20261219.css"
STYLE=""".shop-market-browse #so-receipts{min-height:42px;border-radius:10px}
.shop-market-browse #receipt-disclaimer{padding:12px 16px;border:1px solid #546a81;border-radius:12px;background:#17283d;line-height:1.6;color:#dfeaff}
.shop-market-browse #receipt-disclaimer strong{color:#ffda79}
#shop-receipt-pane[hidden],#receipt-disclaimer[hidden],#so-receipts[hidden]{display:none!important}
"""

def replace(s,a,b):
    if s.count(a)!=1:raise ValueError("Unexpected source near "+a[:75])
    return s.replace(a,b,1)

def html(s):
    s=replace(s,Path(OLD).name,Path(NEW).name)
    s=replace(s,'</head>','<link rel="stylesheet" href="./'+Path(CSS).name+'">\n</head>')
    s=replace(s,'<button id="admin" hidden disabled>','<button id="so-receipts" type="button" aria-pressed="false" hidden disabled>SO 模拟凭证</button><button id="admin" hidden disabled>')
    return replace(s,'<section id="incoming-so-preview" hidden></section>',
        '''<div id="shop-receipt-pane" hidden>
  <p id="receipt-disclaimer" hidden><strong>仅用于模拟验收，不是支付。</strong> 不创建订单、不转账、不扣 SO，也不改变开店或上架资格。</p>
  <section id="incoming-so-preview" hidden></section>
</div>''')

def js(s):
    s=replace(s,'ordersMode=false, listingsReady','ordersMode=false, receiptsMode=false, listingsReady')
    s=replace(s,'version++;ordersMode=false;myMode=false;','version++;ordersMode=false;myMode=false;receiptsMode=false;')
    s=replace(s,'  syncIncoming(member||platform);\n  const browsing=member&&!myMode&&!ordersMode;',
        '''  const receiptView=Boolean(member&&incomingEnabled&&receiptsMode);
  const paneOpen=Boolean(platform||receiptView);
  el("shop-receipt-pane").hidden=!paneOpen;
  el("receipt-disclaimer").hidden=!receiptView;
  el("so-receipts").hidden=!member||!incomingEnabled;
  el("so-receipts").setAttribute("aria-pressed",String(receiptView));
  // Mount on first visit, keep the in-memory draft while switching views, and
  // let the existing session change path tear it down on logout or wallet change.
  syncIncoming(platform||receiptView||Boolean(member&&incomingSession===shopSession));
  const browsing=member&&!myMode&&!ordersMode&&!receiptsMode;''')
    s=replace(s,'String(!myMode&&!ordersMode)','String(!myMode&&!ordersMode&&!receiptsMode)')
    s=replace(s,'||!dashboardKey||myMode||ordersMode)return;','||!dashboardKey||myMode||ordersMode||receiptsMode)return;')
    s=replace(s,'["member","own-shop","my-orders","admin","walletPicker","logout"]',
                 '["member","own-shop","my-orders","so-receipts","admin","walletPicker","logout"]')
    s=replace(s,'  myMode=own;ordersMode=orders&&!own;showCurrentView();',
        '  myMode=own;ordersMode=orders&&!own;receiptsMode=false;showCurrentView();')
    return replace(s,' el("member").onclick=()=>withButton(el("member"),()=>chooseView(false));',
        ''' el("so-receipts").onclick=()=>{
  if(adminMode||storeRoute||!incomingEnabled||shopSession?.role!=="member"||!dashboardKey||Date.now()>=shopSession.expiresAt)return;
  myMode=false;ordersMode=false;receiptsMode=true;showCurrentView();
  note("这里仅提交模拟凭证，不会发起任何付款或转账。");
 };
 el("member").onclick=()=>withButton(el("member"),()=>chooseView(false));''')

def build(src,out):
    if sha256(src.read_bytes()).hexdigest()!=BASE or out.exists():
        raise ValueError("Use the verified current staging release and choose a fresh output.")
    with ZipFile(src) as a:
        names=a.namelist()
        if len(names)!=len(set(names)) or NEW in names or CSS in names:raise ValueError("Duplicate assets")
        before=a.read(OLD).decode()
        if "https://staging.siduoprotocol.com" not in before or "https://siduoprotocol.com" in before:
            raise ValueError("Expected staging only")
        new_html=html(a.read(HTML).decode())
        out_js=js(before)
        with ZipFile(out,"x") as b:
            for f in a.infolist():b.writestr(copy(f),new_html.encode() if f.filename==HTML else a.read(f))
            b.writestr(NEW,out_js.encode());b.writestr(CSS,STYLE.encode())

if __name__=="__main__":build(Path(sys.argv[1]),Path(sys.argv[2]))
