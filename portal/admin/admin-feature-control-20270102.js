(() => {
 'use strict';
 const labels={member:'会员服务',commerce:'商城体验',merchant:'商家经营',engagement:'互动与运营'};
 const valid=x=>x&&/^[a-z][a-z0-9_]{1,47}$/.test(x.key)&&typeof x.label==='string'&&x.label.length>0&&x.label.length<=64&&Object.hasOwn(labels,x.category)&&typeof x.installed==='boolean'&&typeof x.enabled==='boolean'&&(!x.enabled||x.installed)&&Number.isSafeInteger(x.revision)&&x.revision>=0;
 function mount({host,request,alive,confirmChange=window.confirm,makeId=()=>crypto.randomUUID()}){
  const d=host.ownerDocument,e=(tag,t)=>{const q=d.createElement(tag);if(t!==undefined)q.textContent=t;return q};let disposed=false,busy=false,seq=0;
  const rowbox=e('div'),status=e('p','正在读取功能开关…'),refresh=e('button','刷新开关');
  refresh.type='button';status.setAttribute('role','status');
  const guest=e('section'),guestRefresh=e('button','读取游客展示审核'),guestStatus=e('p'),guestRows=e('div');guest.className='card';guest.hidden=true;guestRefresh.type='button';guestStatus.setAttribute('role','status');guest.append(e('h3','游客展示审核'),e('p','仅审核商家自愿公开的文字和首图，不改变正常会员商品、资金或订单。'),guestRefresh,guestStatus,guestRows);
  host.replaceChildren(refresh,status,rowbox,guest);
  const current=()=>!disposed&&alive()&&host.isConnected;
  let rows=[];
  function draw(){
   if(!current())return;
   const sections=[];
   for(const [category,label] of Object.entries(labels)){
    const group=e('section');group.className='card';group.append(e('h3',label));
    for(const x of rows.filter(r=>r.category===category)){
     const item=e('article');item.append(e('strong',x.label),e('p',!x.installed?'尚未安装 · 保持关闭':x.enabled?'已开放':'已关闭'));
     if(x.installed){const b=e('button',x.enabled?'关闭功能':'开放功能');b.type='button';b.disabled=busy;b.onclick=()=>mutate(x,!x.enabled);item.append(b)}
     else{const b=e('button','待安装验收');b.type='button';b.disabled=true;item.append(b)}
     group.append(item);
    }
    sections.push(group);
   }
   rowbox.replaceChildren(...sections);guest.hidden=!rows.some(r=>r.key==="guest_catalog"&&r.installed);if(guest.hidden)guestRows.replaceChildren();
  }
  async function read(){
   if(!current()||busy)return;const version=++seq;refresh.disabled=true;status.textContent='正在读取…';
   try{const result=await request('admin_list',{});if(!current()||version!==seq)return;const arr=result?.features;
    if(!Array.isArray(arr)||arr.length>50||arr.some(x=>!valid(x))||new Set(arr.map(x=>x.key)).size!==arr.length)throw Error('FORMAT');
    rows=arr;draw();status.textContent='已同步。开关只影响可选功能，不改变资金或原有订单。';
   }catch{if(current()&&version===seq){rows=[];rowbox.replaceChildren();guest.hidden=true;guestRows.replaceChildren();status.textContent='暂时无法读取开关；不修改现有配置。';}}
   finally{if(current()&&version===seq)refresh.disabled=false}
  }
  async function mutate(x,want){
   if(!current()||busy||!x.installed||!rows.some(r=>r.key===x.key&&r.revision===x.revision))return;
   if(!confirmChange('确认'+(want?'开放':'关闭')+'「'+x.label+'」？只影响该可选功能，不改变原有订单或资金。'))return;
   busy=true;draw();refresh.disabled=true;status.textContent='正在保存…';
   try{const r=await request('admin_set',{key:x.key,enabled:want,revision:x.revision,requestId:makeId()});
    if(!current())return;if(r?.result?.key!==x.key||r.result.enabled!==want)throw Error('FORMAT');
    status.textContent='配置已保存，正在复核…';
   }catch{if(current())status.textContent='未确认保存结果，正在重新读取，请勿重复提交。';}
   finally{busy=false;if(current())await read();}
  }
  let guestBusy=false;
  async function guestRead(){
   if(!current()||guest.hidden||guestBusy)return;guestBusy=true;guestRefresh.disabled=true;guestStatus.textContent='正在读取…';guestRows.replaceChildren();
   try{const result=(await request('guest_admin_list',{}))?.result;if(!current())return;
    if(typeof result?.enabled!=='boolean'||!Array.isArray(result.items)||result.items.length>100)throw Error('FORMAT');
    guestStatus.textContent=result.items.length?'请核对商家明确授权的对外展示信息。':'暂无待审核的公开展示申请。';
    for(const x of result.items){
      if(!x||typeof x.id!=='string'||!Number.isSafeInteger(x.revision)||typeof x.title!=='string'||typeof x.summary!=='string'||typeof x.store!=='string')throw Error('FORMAT');
      const c=e('article');c.className='card';c.append(e('h4',x.title),e('p','商家：'+x.store),e('p',x.summary),e('p',x.visible?'已通过审核':x.current&&x.consented?'待审核':'原商品已有变更或不可发布'));
      if(typeof x.photo==='string'&&x.photo.length<=64000&&/^[A-Za-z0-9+/]+={0,2}$/.test(x.photo)){const image=e('img');image.alt='商家明确授权的公开首图';image.src='data:image/webp;base64,'+x.photo;image.width=160;c.append(image);}
      for(const [approved,label] of [[true,'批准公开'],[false,'撤下公开展示']]){
       const b=e('button',label);b.type='button';b.disabled=approved&&(!result.enabled||!x.current||!x.consented||x.approved);b.onclick=async()=>{if(!current()||guestBusy||!confirmChange(approved?'确认公开这份文字及所展示首图？任何互联网访客都可能浏览。':'确认撤下该商品的游客公开展示？'))return;guestBusy=true;guestRefresh.disabled=true;for(const btn of guestRows.querySelectorAll('button'))btn.disabled=true;
        try{const r=await request('guest_admin_review',{publication:x.id,submissionRevision:x.revision,approved});if(!r?.result?.state)throw Error('FORMAT');guestStatus.textContent='操作已处理，重新读取。';}catch{guestStatus.textContent='未确认结果，重新读取。';}finally{guestBusy=false;if(current())void guestRead();}};c.append(b);}
      guestRows.append(c);
    }
   }catch{if(current()){guestRows.replaceChildren();guestStatus.textContent='公开展示审核暂不可读取。';}}finally{guestBusy=false;if(current())guestRefresh.disabled=false}
  }
  guestRefresh.onclick=()=>void guestRead();
  refresh.onclick=()=>void read();void read();
  return {dispose(){disposed=true;seq++;rows=[];host.replaceChildren();},read};
 }
 window.SIDUOAdminFeatures={mount};
})();
