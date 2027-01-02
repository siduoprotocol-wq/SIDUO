(() => {
 'use strict';
 // View-only adapter. Original controls own authorization, handoff, data, payment and mutation.
 const doc=document,el=id=>doc.getElementById(id),nav=el('shopExperienceNav'),catalog=el('listing-catalog'),tools=el('shopCatalogTools'),panel=el('listing-catalog-panel'),returnLink=el('member-center-return');
 if(!nav||!catalog||!tools||!panel||!returnLink||!window.MutationObserver)return;
 const url=new URL(location.href);if(url.searchParams.get('platform-admin')==='1')return;
 // Independent storefronts keep merchant branding within the shared app canvas.
 const inStorefront=()=>/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(new URL(location.href).searchParams.get('store')||'');
 const member=el('member'),orders=el('member-orders'),own=el('own-shop'),logout=el('logout');
 if(!member||!orders||!own||!logout)return;
 const root=doc.querySelector('main'),baseReturn=returnLink.getAttribute('href');
 const tabs={home:['首页','M3 10 12 3l9 7v10H3z M9 20v-7h6v7'],mall:['商城','M4 8h16l-1 13H5z M9 8V6a3 3 0 0 1 6 0v2'],messages:['消息','M4 5h16v13H8l-4 3z M8 10h8M8 14h5'],ecosystem:['生态','M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M3 12h18M12 3v18'],mine:['我的','M12 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8 M4 21v-2a8 8 0 0 1 16 0v2']};
 const buttons={},categories={'all':'全部','digital':'线上服务','physical':'实物商品'};
 let filter='all',wasActive=false,walletDisclosure=null,walletAnchor=null;
 const walletPicker=el('walletPicker'),walletLabel=doc.querySelector?.('label[for="walletPicker"]');
 function presentWallet(on){
   if(!walletPicker||!walletLabel||!walletPicker.parentNode)return;
   if(on&&!walletDisclosure&&walletLabel.parentNode===walletPicker.parentNode){
     const parent=walletPicker.parentNode;
     walletAnchor=doc.createComment('original wallet control location');
     parent.insertBefore(walletAnchor,walletLabel);
     const box=doc.createElement('details');box.className='shop-wallet-disclosure';
     const title=doc.createElement('summary');title.textContent='钱包已连接 · 切换钱包';
     box.append(title,walletLabel,walletPicker);parent.insertBefore(box,walletAnchor.nextSibling);walletDisclosure=box;
   }else if(!on&&walletDisclosure&&walletAnchor?.parentNode){
     const parent=walletAnchor.parentNode;parent.insertBefore(walletLabel,walletDisclosure);parent.insertBefore(walletPicker,walletDisclosure);walletDisclosure.remove();walletAnchor.remove();walletDisclosure=null;walletAnchor=null;
   }
 }

 const signed=()=>!logout.hidden&&!member.hidden&&returnLink.getAttribute('href')?.startsWith('../member/');
 const active=()=>!inStorefront()&&!orders.hidden&&signed();
 const signedStore=()=>inStorefront()&&signed();
 const button=(label,fn)=>{const b=doc.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);return b};
 function go(name){
  const store=signedStore();
  if((!active()&&!store)||member.disabled||(!store&&orders.disabled)||document.body?.dataset.siduoHandoff)return;
  if(name==='mall'){if(store){el('storefront-return')?.click();return;}if(!member.hidden)member.click();return;}
  if(!['home','messages','ecosystem','mine'].includes(name))return;
  // Assign only the exact first-party member path and known fragment. Existing onClick
  // continues to validate wallet/session and issue the short-lived handoff if available.
  const routeVersion=name==='mine'?'member-mine-transition-20270102':'app-entry-audit-20270102-2027';
  returnLink.setAttribute('href','../member/?entry=login&v='+routeVersion+'&siduo-view='+name);
  returnLink.click();
 }
 for(const [name,[label,path]] of Object.entries(tabs)){
  const b=button('',()=>go(name));b.className='shop-experience-tab';b.dataset.shopExperience=name;
  const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const p=doc.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',path);svg.append(p);
  const span=doc.createElement('span');span.textContent=label;b.append(svg,span);b.setAttribute('aria-current',name==='mall'?'page':'false');nav.append(b);buttons[name]=b;
 }
 // A normal use of the original link always returns to the original destination.
 returnLink.addEventListener('click',event=>{if(event.isTrusted&&baseReturn?.startsWith('../member/'))returnLink.setAttribute('href',baseReturn)},true);
 const search=doc.createElement('input');search.type='search';search.placeholder='搜索已上架商品';search.setAttribute('aria-label','搜索商品');search.maxLength=100;search.autocomplete='off';
 const chips=doc.createElement('div');chips.className='shop-catalog-chips';
 const count=doc.createElement('p');count.className='shop-catalog-count';count.setAttribute('role','status');
 const categoriesButtons={};
 for(const [key,label] of Object.entries(categories)){const b=button(label,()=>{filter=key;apply()});b.className='shop-catalog-chip';chips.append(b);categoriesButtons[key]=b}
 tools.append(search,chips,count);search.addEventListener('input',apply);
 function apply(){
  const q=search.value.trim().toLocaleLowerCase();
  for(const [key,b] of Object.entries(categoriesButtons))b.setAttribute('aria-pressed',String(filter===key));
  const cards=[...catalog.children].filter(c=>c.classList.contains('catalog-product')||c.classList.contains('sku-group'));
  let matched=0,kept=0;
  for(const card of cards){
   const titles=[...card.querySelectorAll('.catalog-title,.sku-group-title')].map(x=>x.textContent.toLocaleLowerCase()).join(' ');
   const deliveries=[...card.querySelectorAll('.catalog-delivery')].map(x=>x.textContent);
   const match=(!q||titles.includes(q))&&(filter==='all'||deliveries.some(t=>filter==='physical'?t.includes('实物商品'):t.includes('线上服务')));
   // A user with an expanded detail may have an in-progress wallet operation. Keep
   // it visible and its original node/handlers untouched regardless of search.
   const expanded=!!card.querySelector('details[open]');
   card.classList.toggle('shop-filter-hidden',!match&&!expanded);
   if(match)matched++;else if(expanded)kept++;
  }
  count.textContent=cards.length?(matched+' 件匹配商品'+(kept?' · 另保留 '+kept+' 件正在查看的商品':'')):'';
 }
 catalog.addEventListener('toggle',apply,true);
 const observer=new MutationObserver(reconcile);
 for(const e of [member,orders,own,logout,panel])observer.observe(e,{attributes:true,attributeFilter:['hidden','disabled','aria-pressed']});
 const itemObserver=new MutationObserver(apply);itemObserver.observe(catalog,{childList:true,subtree:true,characterData:true});
 function reconcile(){
  const on=active(),store=inStorefront(),storeSigned=signedStore();nav.hidden=!(on||storeSigned);tools.hidden=!on||panel.hidden;
  if(root){root.classList.toggle('shop-experience-active',true);root.classList.toggle('shop-experience-store',store);root.classList.toggle('shop-experience-store-signed',storeSigned);root.classList.toggle('shop-experience-login-required',!signed());}
  if(on!==wasActive)presentWallet(on);
  for(const b of Object.values(buttons))b.disabled=!(on||storeSigned)||member.disabled||(!storeSigned&&orders.disabled);
  if(!on&&wasActive){search.value='';filter='all';returnLink.setAttribute('href',baseReturn);apply()}
  if(on&&!wasActive)apply();
  wasActive=on;
 }
 const status=el('status');
 function compactStatus(){if(status)status.dataset.storeReadyNote=String(status.textContent.trim()==='已打开会员店铺。');}
 if(status){const statusObserver=new MutationObserver(compactStatus);statusObserver.observe(status,{childList:true,characterData:true,subtree:true});compactStatus();}
 reconcile();
})();
