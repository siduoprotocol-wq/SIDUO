#!/usr/bin/env python3
"""Prepare a staging shop-only layout. No data, authentication or production changes."""
from copy import copy
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile
import sys

BASE="483d006e5c1d13330b3ebe551c68bd6db60e268a3c3042ef1d86dfd49edde21f"
HTML="portal/shop/index.html"
OLD="portal/shop/shop-wallet-reuse-20261218.js"
NEW="portal/shop/shop-market-navigation-20261219.js"
CSS="portal/shop/shop-market-navigation-20261219.css"
TOOLBAR="""<section id="market-browse-tools" class="market-browse-tools" hidden aria-label="查找商品">
  <h2>逛商品</h2>
  <p>按来源筛选，或直接搜商品。会员商品仅展示，平台测试商品可提交测试单。</p>
  <div class="catalog-controls">
    <div class="catalog-filters" role="group" aria-label="商品来源">
      <button type="button" data-catalog-source="all" aria-pressed="true">全部商品</button>
      <button type="button" data-catalog-source="member" aria-pressed="false">会员商品</button>
      <button type="button" data-catalog-source="platform" aria-pressed="false">平台测试商品</button>
    </div>
    <label class="catalog-search">搜索商品<input id="catalog-query" type="search" maxlength="80" placeholder="输入商品名称或关键词"></label>
  </div>
  <p id="catalog-results" class="catalog-results" role="status" aria-live="polite"></p>
  <p id="catalog-no-results" class="catalog-empty" hidden></p>
</section>
"""
STYLES="""
.shop-market-browse header{padding:clamp(14px,2vw,25px) clamp(18px,4vw,32px);border:1px solid #344965;border-radius:20px;background:radial-gradient(ellipse at top right,#2a3342 0%,transparent 62%),#142337}
.shop-market-browse header .label,.market-eyebrow{color:#ffda79;letter-spacing:.1em;font-size:.77rem;font-weight:750}
.shop-market-browse header h1{font-size:clamp(32px,5vw,51px);margin:.25rem 0 .5rem}.shop-market-browse header p{margin:.35rem 0}
.shop-market-browse .roles{padding:12px 14px}
.shop-market-browse .roles .row{margin:0;align-items:center}
#shop-wallet-entry:not([hidden]){margin:0 0 12px}
#shop-wallet-state{color:#dbe8f5;font-size:.84rem;margin:0 0 .45rem}
.shop-market-browse #member,.shop-market-browse #own-shop,.shop-market-browse #my-orders{min-height:42px;border-radius:10px}
.shop-market-browse .roles button[aria-pressed="true"],.catalog-filters button[aria-pressed="true"]{background:#ffda79;color:#132133;border-color:#ffda79;font-weight:750}
.market-browse-tools{box-sizing:border-box;padding:clamp(14px,3vw,24px);border:1px solid #48617d;border-radius:16px;background:#15263c}
.market-browse-tools h2{margin:.35rem 0}.market-browse-tools p{margin:.45rem 0;line-height:1.55}
.catalog-controls{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin-top:15px}
.catalog-filters{display:flex;flex-wrap:wrap;gap:8px}
.catalog-filters button{padding:.62rem .85rem;min-height:42px}
.catalog-search{display:grid;gap:.28rem;flex:1 1 200px;font-size:.86rem;font-weight:650}
.catalog-search input{box-sizing:border-box;width:100%;min-width:0;color:#f0f4ff;background:#101c2c;border:1px solid #6c84a0;border-radius:9px;padding:.62rem;font:inherit}
.catalog-results{color:#d2e0f3}.catalog-empty{padding:12px;border:1px dashed #5d7492;border-radius:9px}
.catalog-chip{display:inline-block;align-self:flex-start;color:#ffdf92;background:#233650;border-radius:999px;padding:.27rem .6rem;margin:0 0 .45rem;font-size:.77rem}
.shop-market-browse #listing-catalog article h3,.shop-market-browse #items article h3{overflow-wrap:anywhere}
.shop-market-browse [hidden],.market-browse-tools [hidden]{display:none!important}
.catalog-controls :focus-visible,.shop-market-browse .roles :focus-visible{outline:3px solid #ffda79;outline-offset:3px}
"""

def one(s,old,new):
    if s.count(old)!=1:raise ValueError(f"Expected one occurrence of {old[:70]}")
    return s.replace(old,new,1)

def edit_html(s):
    s=one(s,Path(OLD).name,Path(NEW).name)
    s=one(s,'</head>','<link rel="stylesheet" href="./'+Path(CSS).name+'">\n</head>')
    s=one(s,'<section class="roles">','<section class="roles">\n<p id="shop-wallet-state" hidden>已登录 · 当前钱包</p>\n<div id="shop-wallet-entry">')
    s=one(s,'<div class="row"><button id="member"','</div>\n<div class="row"><button id="member"')
    s=one(s,'<button id="own-shop"','<button id="my-orders" type="button" aria-pressed="false" hidden disabled>我的订单</button><button id="own-shop"')
    return one(s,'<section id="listing-catalog-panel" hidden>',TOOLBAR+'<section id="listing-catalog-panel" hidden>')

def edit_js(s):
    s=one(s,' el("admin").hidden=!adminMode;', ''' document.documentElement.classList.toggle("shop-market-browse",!adminMode&&!storeRoute);
 el("my-orders").hidden=adminMode||Boolean(storeRoute);
 el("admin").hidden=!adminMode;''')
    s=one(s,' let myMode=false, listingsReady=false, storeReady=false;',
             ' let myMode=false, ordersMode=false, listingsReady=false, storeReady=false;\n let catalogSource="all";')
    s=one(s,'  el("listing-catalog-panel").hidden=!member||myMode||!listingsReady;', '''  const browsing=member&&!myMode&&!ordersMode;
  el("shop-wallet-entry").hidden=Boolean(member);
  el("shop-wallet-state").hidden=!member;
  el("market-browse-tools").hidden=!browsing;
  el("listing-catalog-panel").hidden=!browsing||!listingsReady||catalogSource==="platform";''')
    s=one(s,'  el("market-items").hidden=!(platform||member&&!myMode);\n  el("market-orders").hidden=!(platform||member&&!myMode);\n  el("member").setAttribute("aria-pressed",String(!myMode));',
'''  el("market-items").hidden=!(platform||browsing&&catalogSource!=="member");
  el("market-orders").hidden=!(platform||member&&ordersMode);
  el("member").setAttribute("aria-pressed",String(!myMode&&!ordersMode));
  el("my-orders").setAttribute("aria-pressed",String(ordersMode));
  if(browsing)filterBrowse();''')
    s=one(s,' function clearPanels(){clearStore();',' function clearPanels(){clearStore();')
    s=one(s,'function reset(message="钱包或网络已切换，请重新签名查看。"){version++;',
             'function reset(message="钱包或网络已切换，请重新签名查看。"){version++;ordersMode=false;myMode=false;catalogSource="all";el("catalog-query").value="";')
    s=one(s,'["member","own-shop","admin","walletPicker","logout"]','["member","own-shop","my-orders","admin","walletPicker","logout"]')
    s=one(s,'const memberLabel=storeRoute?"进入会员店铺":"进入会员商城";',
        'const memberLabel=storeRoute?"进入会员店铺":shopSession?.role==="member"?"逛商城":"登录逛商城";')
    search=''' function normalizeCatalog(value){
  return String(value??"").slice(0,1800).normalize("NFKC").toLocaleLowerCase("zh-CN");
 }
 function identifyCatalog(card,source,row){
  card.dataset.catalogSource=source;
  card.dataset.catalogSearch=normalizeCatalog(row.title)+" "+normalizeCatalog(row.description);
  const badge=node("span",source==="member"?"会员商品":"平台测试商品");
  badge.className="catalog-chip";card.prepend(badge);
 }
 function filterBrowse(){
  if(adminMode||storeRoute||shopSession?.role!=="member"||!dashboardKey||myMode||ordersMode)return;
  const q=normalizeCatalog(el("catalog-query").value).trim().split(/\\s+/).filter(Boolean);
  let count=0;
  const counts={"listing-catalog":0,items:0};
  for(const section of ["listing-catalog","items"]){
   const host=el(section);
   const cards=host.querySelectorAll("[data-catalog-source]");
   for(const card of cards){
    const match=(catalogSource==="all"||card.dataset.catalogSource===catalogSource)&&
       q.every(term=>card.dataset.catalogSearch.includes(term));
    card.hidden=!match;if(match){count++;counts[section]++;}
   }
   if(host.emptyRow)host.emptyRow.hidden=true;
  }
  el("listing-catalog-panel").hidden=!listingsReady||counts["listing-catalog"]===0;
  el("market-items").hidden=counts.items===0;
  const blank=el("catalog-no-results");
  blank.hidden=count!==0;
  blank.textContent=count?"":q.length?"没有匹配商品。换个关键词，或选择「全部商品」再试。":"这个分类暂时没有商品。";
  el("catalog-results").textContent=count+" 件商品";
  for(const chip of document.querySelectorAll(".catalog-filters [data-catalog-source]"))
   chip.setAttribute("aria-pressed",String(chip.dataset.catalogSource===catalogSource));
 }
 el("catalog-query").oninput=()=>filterBrowse();
 for(const chip of document.querySelectorAll(".catalog-filters [data-catalog-source]"))chip.onclick=()=>{
  const source=chip.dataset.catalogSource;
  if(!["all","member","platform"].includes(source)||adminMode||storeRoute||shopSession?.role!=="member")return;
  catalogSource=source;showCurrentView();
 };
'''
    s=one(s,' function renderListings(data,adm){',search+' function renderListings(data,adm){')
    s=one(s,'node("p",item.description),photoGallery(item,false));return c;',
        'node("p",item.description),photoGallery(item,false));identifyCatalog(c,"member",item);return c;')
    s=one(s,'else card.append(button("提交 1 件测试订单",','else {identifyCatalog(card,"platform",item);card.append(button("提交 1 件测试订单",')
    s=one(s,'},!item.in_stock,"sku:"+item.sku));\n   return card;','},!item.in_stock,"sku:"+item.sku));}\n   return card;')
    s=one(s,' async function chooseView(own){\n  const wasOwn=myMode;myMode=own;showCurrentView();\n  if(!shopSession||!dashboardKey||storeRoute||(!own&&!wasOwn))await openMember();',
''' async function chooseView(own,orders=false){
  myMode=own;ordersMode=orders&&!own;showCurrentView();
  if(!shopSession||!dashboardKey||storeRoute)await openMember();''')
    s=one(s,'note(own?"在这里开店、上货和管理自己的商品。":"这里展示已审核上架的商品。");',
        'note(own?"在这里管理店铺和商品。":ordersMode?"在这里查看你的测试订单。":"在这里浏览和筛选商品。");')
    return one(s,' el("own-shop").onclick=', ' el("my-orders").onclick=()=>withButton(el("my-orders"),()=>chooseView(false,true));\n el("own-shop").onclick=')

def build(src,out):
    if sha256(src.read_bytes()).hexdigest()!=BASE or out.exists():raise ValueError("Use reviewed staging base and new output")
    with ZipFile(src) as a:
        names=a.namelist()
        if len(names)!=len(set(names)) or set([NEW,CSS])&set(names):raise ValueError("Duplicate assets")
        old=a.read(OLD).decode()
        if 'https://staging.siduoprotocol.com' not in old or 'https://siduoprotocol.com' in old:
            raise ValueError("Only the staging version is accepted")
        h=edit_html(a.read(HTML).decode());j=edit_js(old)
        with ZipFile(out,"x") as b:
            for f in a.infolist():b.writestr(copy(f),h.encode() if f.filename==HTML else a.read(f))
            b.writestr(NEW,j.encode());b.writestr(CSS,STYLES.encode())

if __name__=="__main__":build(Path(sys.argv[1]),Path(sys.argv[2]))
