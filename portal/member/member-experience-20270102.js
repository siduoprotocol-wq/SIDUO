(() => {
  'use strict';
  // Presentation only. The original authenticated member UI owns data, access and wallet operations.
  const view = document.getElementById('memberView');
  const rail = document.getElementById('memberExperienceNav');
  const shop = document.getElementById('memberShop');
  if (!view || !rail || !shop || !window.MutationObserver) return;
  const existing = name => document.getElementById('memberTab' + name);
  const groupFor = name => ['Rewards','Invites','Rights'].includes(name) ? 'ecosystem' : name === 'Messages' ? 'messages' : 'mine';
  const groups = {home:['首页','M3 10 12 3l9 7v10H3z M9 20v-7h6v7'],mall:['商城','M4 8h16l-1 13H5z M9 8V6a3 3 0 0 1 6 0v2'],messages:['消息','M4 5h16v13H8l-4 3z M8 10h8M8 14h5'],ecosystem:['生态','M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M3 12h18M12 3v18'],mine:['我的','M12 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8 M4 21v-2a8 8 0 0 1 16 0v2']};
  const buttons = {};
  const homeShortcuts = view.querySelector?.('.member-shortcuts');
  const homeActions = [];
  let lastOpen = false, page='home';
  const routeQuery=new URLSearchParams(window.location?.search||'').get('siduo-view');
  const targetHash=window.location?.hash||(routeQuery?'#siduo-view='+routeQuery:'');
  const storeTarget=/^#siduo-view=store:([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/.exec(targetHash)?.[1];
  const destination = storeTarget?'store':{'#siduo-view=home':'home','#siduo-view=mall':'mall','#siduo-view=messages':'messages','#siduo-view=ecosystem':'ecosystem','#siduo-view=mine':'mine','#siduo-view=shop-orders':'shop-orders','#siduo-view=shop-favorites':'shop-favorites'}[targetHash] || null;
  let destinationUsed = false;
  const panes = ['Profile','Assets','Recharge','Orders','Rewards','Invites','Rights','Messages','Security'];
  const visible = el => !!el && !el.hidden && !el.disabled;
  function setPage(next) {
    page=next;
    view.dataset.experiencePage=next;
    const heading=document.getElementById('memberSectionHead'),title=document.getElementById('memberSectionTitle');
    if(heading&&title){heading.hidden=next==='home';title.textContent=({messages:'消息',ecosystem:'生态',mine:'我的'})[next]||'';}
    for (const [name,btn] of Object.entries(buttons)) {
      btn.setAttribute('aria-current',name===next?'page':'false');
    }
  }
  function selectPane(name) {
    const tab=existing(name);
    if (!visible(tab) || view.hidden) return false;
    setPage(groupFor(name)); tab.click();
    return true;
  }
  function go(name) {
    if (view.hidden || document.body?.dataset.siduoHandoff) return;
    if (name==='home') { setPage('home'); return; }
    if (name==='mall') { if (!shop.hidden) shop.querySelector('a')?.click(); return; }
    if (name==='store'&&storeTarget&&!shop.hidden) {
      const link=shop.querySelector('a');if(!link)return;
      const old=link.getAttribute('href');
      link.setAttribute('href','../shop/?store='+storeTarget);
      try{link.click();}finally{if(old===null)link.removeAttribute('href');else link.setAttribute('href',old);}
      return;
    }
    if (name==='shop-favorites'&&!shop.hidden) { const link=shop.querySelector('#memberShopFavoriteLink');if(link&&!link.hidden)link.click();return; }
    if (name==='shop-orders') { if (!shop.hidden) shop.querySelector('#memberShopOrdersLink')?.click(); return; }
    if (name==='messages') selectPane('Messages');
    if (name==='ecosystem') selectPane('Rights');
    if (name==='mine') selectPane('Profile');
  }
  // Returning home while authenticated is a view switch, not a logout or
  // second wallet connection. Without a session the native app-home link works.
  document.querySelector('.member-back')?.addEventListener('click',event=>{
    if(view.hidden||document.body?.dataset.siduoHandoff||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();go('home');window.scrollTo(0,0);
  });
  for (const [name,[label,path]] of Object.entries(groups)) {
    const btn=document.createElement('button'); btn.type='button';btn.className='member-experience-tab';btn.dataset.experienceTarget=name;
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',path);svg.append(p);
    const span=document.createElement('span');span.textContent=label;btn.append(svg,span);btn.addEventListener('click',()=>go(name));
    buttons[name]=btn;rail.append(btn);
  }
  if(homeShortcuts){
    for(const [pane,label,caption] of [['Recharge','充值 SO','充值通道'],['Orders','充值订单','查看进度'],['Messages','消息中心','通知与公告']]){
      const b=document.createElement('button');b.type='button';b.className='member-experience-shortcut';b.dataset.memberAppIcon=pane;
      const title=document.createElement('strong'),sub=document.createElement('span');title.textContent=label;sub.textContent=caption;b.append(title,sub);
      b.addEventListener('click',()=>selectPane(pane));homeShortcuts.append(b);homeActions.push({pane,b});
    }
  }
  function reconcile() {
    const isOpen=!view.hidden;
    rail.hidden=!isOpen;
    buttons.mall.hidden=shop.hidden;
    buttons.messages.disabled=!visible(existing('Messages'));
    buttons.ecosystem.disabled=!visible(existing('Rights'));
    buttons.mine.disabled=!visible(existing('Profile'));
    for(const {pane,b} of homeActions){b.hidden=!visible(existing(pane));}
    if (isOpen && !lastOpen) {
      setPage('home');
      if (destination && !destinationUsed) { destinationUsed = true; go(destination); }
    }
    if (!isOpen) setPage('home');
    lastOpen=isOpen;
  }
  const observer=new MutationObserver(reconcile);
  observer.observe(view,{attributes:true,attributeFilter:['hidden']});
  observer.observe(shop,{attributes:true,attributeFilter:['hidden']});
  for (const name of panes) {
    const tab=existing(name);
    if(!tab) continue;
    tab.addEventListener('click', () => { if(!view.hidden && visible(tab)) setPage(groupFor(name)); });
    observer.observe(tab,{attributes:true,attributeFilter:['hidden','disabled']});
  }
  // The original summary shortcuts retain their original openPane handlers.
  view.addEventListener('click', event => {
    const b=event.target.closest('[data-member-shortcut]');
    if(b && view.contains(b) && visible(b) && visible(existing(b.dataset.memberShortcut))) setPage(groupFor(b.dataset.memberShortcut));
  });
  reconcile();
})();
