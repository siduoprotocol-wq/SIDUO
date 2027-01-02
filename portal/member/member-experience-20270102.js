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
  let lastOpen = false, page='home', detail=null, restoring=false, instance='';
  const ecologyPanes=['Rights','Rewards','Invites'];
  const back=document.querySelector('.member-back');
  const history=window.history;
  const guestEcologyBack=new URLSearchParams(window.location?.search||'').get('return')==='ecosystem';
  if(guestEcologyBack&&back)back.setAttribute('href','/#ecosystem');
  function writeHistory(mode,next,pane=null){
    if(!instance||!history?.[mode])return;
    try{
      const state=history.state||{};
      const current=state.siduoMemberView;
      if(mode==='pushState'&&current?.instance===instance&&current.page===next&&current.pane===pane)return;
      history[mode]({...state,siduoMemberView:{instance,page:next,pane}},'');
    }catch{/* navigation remains available even if browser history is blocked */}
  }
  function remember(next,pane=null){
    if(!restoring)writeHistory('pushState',next,pane);
  }
  const routeQuery=new URLSearchParams(window.location?.search||'').get('siduo-view');
  const targetHash=window.location?.hash||(routeQuery?'#siduo-view='+routeQuery:'');
  const storeTarget=/^#siduo-view=store:([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/.exec(targetHash)?.[1];
  const destination = storeTarget?'store':{'#siduo-view=home':'home','#siduo-view=mall':'mall','#siduo-view=messages':'messages','#siduo-view=ecosystem':'ecosystem','#siduo-view=mine':'mine','#siduo-view=shop-orders':'shop-orders','#siduo-view=shop-favorites':'shop-favorites'}[targetHash] || null;
  let destinationUsed = false;
  const panes = ['Profile','Assets','Recharge','Orders','Rewards','Invites','Rights','Messages','Security'];
  const visible = el => !!el && !el.hidden && !el.disabled;
  function setPage(next,pane=null) {
    page=next;detail=pane;
    view.dataset.ecosystemDetail=next==='ecosystem'&&pane?'true':'false';
    if(back)back.textContent=(next==='ecosystem'&&pane)||(view.hidden&&guestEcologyBack)?'← 返回生态':'← 返回主页';
    view.dataset.experiencePage=next;
    const heading=document.getElementById('memberSectionHead'),title=document.getElementById('memberSectionTitle');
    if(heading&&title){heading.hidden=next==='home'||(next==='ecosystem'&&Boolean(pane));title.textContent=({messages:'消息',ecosystem:'生态',mine:'我的'})[next]||'';}
    for (const [name,btn] of Object.entries(buttons)) {
      btn.setAttribute('aria-current',name===next?'page':'false');
    }
  }
  function selectPane(name) {
    const tab=existing(name);
    if (!visible(tab) || view.hidden) return false;
    tab.click();
    return true;
  }
  function go(name) {
    if (view.hidden || document.body?.dataset.siduoHandoff) return;
    if (name==='home') { setPage('home');remember('home');window.scrollTo(0,0);return; }
    if (name==='mall') { if (!shop.hidden) shop.querySelector('a')?.click(); return; }
    if (name==='store'&&storeTarget&&!shop.hidden) {
      const link=shop.querySelector('a');if(!link)return;
      const old=link.getAttribute('href');
      link.setAttribute('href','../shop/?store='+storeTarget+'&v=app-entry-audit-20270102-2027');
      try{link.click();}finally{if(old===null)link.removeAttribute('href');else link.setAttribute('href',old);}
      return;
    }
    if (name==='shop-favorites'&&!shop.hidden) { const link=shop.querySelector('#memberShopFavoriteLink');if(link&&!link.hidden)link.click();return; }
    if (name==='shop-orders') { if (!shop.hidden) shop.querySelector('#memberShopOrdersLink')?.click(); return; }
    if (name==='messages') selectPane('Messages');
    if (name==='ecosystem') {setPage('ecosystem');remember('ecosystem');window.scrollTo(0,0);}
    if (name==='mine') selectPane('Profile');
  }
  // Returning home while authenticated is a view switch, not a logout or
  // second wallet connection. Without a session the native app-home link works.
  function visitPane(name){
    const next=groupFor(name);
    if(next==='ecosystem'&&ecologyPanes.includes(name)){
      // Always record a same-document overview before a detail, including an
      // invitation shortcut entered from home. Back never needs to reload.
      if(!restoring&&(page!=='ecosystem'||(detail&&detail!==name))){
        setPage('ecosystem');remember('ecosystem');
      }
      setPage('ecosystem',name);remember('ecosystem',name);
    }else{setPage(next);remember(next,name);}
    window.scrollTo(0,0);
  }
  back?.addEventListener('click',event=>{
    if(document.body?.dataset.siduoHandoff||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    if(view.hidden){
      if(guestEcologyBack){event.preventDefault();window.location.assign('/#ecosystem');}
      return;
    }
    event.preventDefault();
    if(page==='ecosystem'&&detail){
      const current=history?.state?.siduoMemberView;
      setPage('ecosystem');window.scrollTo(0,0);
      if(current?.instance===instance&&current.page==='ecosystem'&&current.pane){try{history.back();return;}catch{}}
      writeHistory('replaceState','ecosystem');return;
    }
    go('home');
  });
  const loginSheet=document.querySelector('details.entry-disclosure');
  loginSheet?.querySelector?.('summary')?.addEventListener('click',event=>{
    if(!view.hidden||!loginSheet.open||document.body?.dataset.siduoHandoff)return;
    // This disclosure's visible “返回” is an app return, not a second old login page.
    event.preventDefault();
    window.location.assign(guestEcologyBack?'/#ecosystem':'/');
  });
  window.addEventListener?.('popstate',event=>{
    const route=event.state?.siduoMemberView;
    if(view.hidden||!instance||route?.instance!==instance||document.body?.dataset.siduoHandoff)return;
    restoring=true;
    try{
      if(route.page==='ecosystem'&&!route.pane){setPage('ecosystem');window.scrollTo(0,0);}
      else if(route.page==='ecosystem'&&ecologyPanes.includes(route.pane)){if(!selectPane(route.pane))setPage('ecosystem');}
      else if(route.page==='home'){setPage('home');window.scrollTo(0,0);}
      else if(['mine','messages'].includes(route.page)&&panes.includes(route.pane)&&groupFor(route.pane)===route.page)selectPane(route.pane);
    }finally{restoring=false;}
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
      instance=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
      setPage('home');writeHistory('replaceState','home');
    }
    if (isOpen && destination && !destinationUsed && !document.body?.dataset.siduoHandoff) {
      // The signed controller alone exposes this view. Select the target only
      // after the inbound handoff has released the navigation guard.
      destinationUsed = true; go(destination);
    }
    if (!isOpen) {instance='';setPage('home');}
    lastOpen=isOpen;
  }
  const observer=new MutationObserver(reconcile);
  observer.observe(view,{attributes:true,attributeFilter:['hidden']});
  if(document.body)observer.observe(document.body,{attributes:true,attributeFilter:['data-siduo-handoff']});
  observer.observe(shop,{attributes:true,attributeFilter:['hidden']});
  for (const name of panes) {
    const tab=existing(name);
    if(!tab) continue;
    tab.addEventListener('click', () => { if(!view.hidden && visible(tab)) visitPane(name); });
    observer.observe(tab,{attributes:true,attributeFilter:['hidden','disabled']});
  }
  // The original summary shortcuts retain their original openPane handlers.
  view.addEventListener('click', event => {
    const b=event.target.closest('[data-member-shortcut]');
    if(b && view.contains(b) && visible(b) && visible(existing(b.dataset.memberShortcut))) visitPane(b.dataset.memberShortcut);
  });
  reconcile();
})();
