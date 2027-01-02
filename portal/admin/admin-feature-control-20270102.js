(() => {
 'use strict';
 const labels={member:'会员服务',commerce:'商城体验',merchant:'商家经营',engagement:'互动与运营'};
 const valid=x=>x&&/^[a-z][a-z0-9_]{1,47}$/.test(x.key)&&typeof x.label==='string'&&x.label.length>0&&x.label.length<=64&&Object.hasOwn(labels,x.category)&&typeof x.installed==='boolean'&&typeof x.enabled==='boolean'&&(!x.enabled||x.installed)&&Number.isSafeInteger(x.revision)&&x.revision>=0;
 function mount({host,request,alive,confirmChange=window.confirm,makeId=()=>crypto.randomUUID()}){
  const d=host.ownerDocument,e=(tag,t)=>{const q=d.createElement(tag);if(t!==undefined)q.textContent=t;return q};let disposed=false,busy=false,seq=0;
  const rowbox=e('div'),status=e('p','正在读取功能开关…'),refresh=e('button','刷新开关');
  refresh.type='button';status.setAttribute('role','status');
  host.replaceChildren(refresh,status,rowbox);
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
   rowbox.replaceChildren(...sections);
  }
  async function read(){
   if(!current()||busy)return;const version=++seq;refresh.disabled=true;status.textContent='正在读取…';
   try{const result=await request('admin_list',{});if(!current()||version!==seq)return;const arr=result?.features;
    if(!Array.isArray(arr)||arr.length>50||arr.some(x=>!valid(x))||new Set(arr.map(x=>x.key)).size!==arr.length)throw Error('FORMAT');
    rows=arr;draw();status.textContent='已同步。开关只影响可选功能，不改变资金或原有订单。';
   }catch{if(current()&&version===seq){rows=[];rowbox.replaceChildren();status.textContent='暂时无法读取开关；不修改现有配置。';}}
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
  refresh.onclick=()=>void read();void read();
  return {dispose(){disposed=true;seq++;rows=[];host.replaceChildren();},read};
 }
 // Separate same-document review workspace. A successful decision updates
 // only its confirmed row; the backend checks all rights, consent and revisions.
 const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
 const validReview=x=>x&&idPattern.test(x.id??'')&&Number.isSafeInteger(x.revision)&&x.revision>=0&&x.revision<Number.MAX_SAFE_INTEGER&&['title','summary','store'].every(k=>typeof x[k]==='string')&&['current','consented','approved','visible'].every(k=>typeof x[k]==='boolean');
 function mountGuestReview({host,request,alive,confirmChange=window.confirm}){
  const d=host.ownerDocument,e=(tag,t)=>{const q=d.createElement(tag);if(t!==undefined)q.textContent=t;return q};
  const refresh=e('button','刷新审核列表'),status=e('p','正在读取游客展示审核…'),list=e('div');
  refresh.type='button';status.setAttribute('role','status');list.className='guest-review-list';host.replaceChildren(refresh,status,list);
  let disposed=false,busy=false,enabled=false;const rows=new Map();
  const current=()=>!disposed&&alive()&&host.isConnected;
  const label=x=>x.visible&&x.current?'已公开':x.approved?'已批准 · 当前不可展示':x.current&&x.consented?'待审核':'原商品已有变更或不可发布';
  function setLocks(){refresh.disabled=busy;for(const r of rows.values()){
    r.approve.disabled=busy||r.unknown||!enabled||!r.data.current||!r.data.consented||r.data.approved;
    r.withdraw.disabled=busy||r.unknown;
    r.retry.disabled=busy;
  }}
  function readResult(r){const v=r?.result;if(typeof v?.enabled!=='boolean'||!Array.isArray(v.items)||v.items.length>100||v.items.some(x=>!validReview(x))||new Set(v.items.map(x=>x.id)).size!==v.items.length)throw Error('FORMAT');return v}
  function renderRow(x,existing){
    const card=existing??e('article');card.className='card guest-review-card';
    const badge=e('p',label(x)),rowStatus=e('p',''),approve=e('button','批准公开'),withdraw=e('button','撤下展示'),retry=e('button','刷新本条');
    badge.className='guest-review-badge';badge.setAttribute('role','status');rowStatus.setAttribute('role','status');rowStatus.className='guest-review-note';
    approve.type=withdraw.type=retry.type='button';approve.className='primary';retry.hidden=true;
    const controls=e('div');controls.className='row guest-review-actions';controls.append(approve,withdraw,retry);
    card.replaceChildren(e('h3',x.title),e('p','商家：'+x.store),badge,e('p',x.summary));
    if(typeof x.photo==='string'&&x.photo.length<=64000&&/^[A-Za-z0-9+/]+={0,2}$/.test(x.photo)){
      const image=e('img');image.alt='商家明确授权的公开首图';image.src='data:image/webp;base64,'+x.photo;image.width=160;card.append(image);
    }
    card.append(controls,rowStatus);
    const r={data:{...x},card,badge,rowStatus,approve,withdraw,retry,unknown:false};rows.set(x.id,r);
    approve.onclick=()=>void decide(r,true);withdraw.onclick=()=>void decide(r,false);retry.onclick=()=>void refreshOne(r);
    return card;
  }
  async function read(){
   if(!current()||busy)return;busy=true;setLocks();status.textContent='正在读取…';
   try{
    const info=await request('admin_list',{});if(!current())return;
    if(!Array.isArray(info?.features)||info.features.length>50||info.features.some(x=>!valid(x)))throw Error('FORMAT');
    if(!info.features.some(x=>x.key==='guest_catalog'&&x.installed)){rows.clear();list.replaceChildren();status.textContent='游客展示尚未安装。';return;}
    const data=readResult(await request('guest_admin_list',{}));if(!current())return;enabled=data.enabled;
    rows.clear();list.replaceChildren(...data.items.map(x=>renderRow(x)));status.textContent=data.items.length?(enabled?'共 '+data.items.length+' 条审核记录。':'游客展示已关闭；只可撤下原展示。'):'暂无公开展示申请。';
   }catch{if(current()){status.textContent='暂时无法读取审核列表；请手动刷新。';for(const r of rows.values()){r.unknown=true;r.retry.hidden=false;}}}
   finally{busy=false;if(current())setLocks()}
  }
  async function decide(r,want){
   if(!current()||busy||r.unknown||rows.get(r.data.id)!==r||(want&&r.approve.disabled)||(!want&&r.withdraw.disabled))return;
   if(!confirmChange(want?'确认公开这份文字及所展示首图？任何互联网访客都可能浏览。':'确认撤下该商品的游客公开展示？'))return;
   busy=true;setLocks();r.rowStatus.textContent='正在处理本条…';
   try{
    const original=r.data;
    const result=await request('guest_admin_review',{publication:original.id,submissionRevision:original.revision,approved:want});if(!current())return;
    if(result?.result?.state!==(want?'published':'withdrawn'))throw Error('FORMAT');
    // The existing database review operation increments precisely one revision.
    // Do not reload or remove surrounding records or change scroll position.
    r.data={...original,approved:want,visible:want,revision:original.revision+1};r.badge.textContent=label(r.data);
    r.rowStatus.textContent=want?'此商品已批准公开。':'此商品已撤下公开展示。';r.retry.hidden=true;
   }catch{if(current()){r.unknown=true;r.retry.hidden=false;r.rowStatus.textContent='本条结果未确认，请刷新本条核对后再操作。';}}
   finally{busy=false;if(current())setLocks()}
  }
  async function refreshOne(r){
   if(!current()||busy||rows.get(r.data.id)!==r)return;busy=true;setLocks();r.rowStatus.textContent='正在核对本条…';
   try{const data=readResult(await request('guest_admin_list',{}));if(!current())return;enabled=data.enabled;const found=data.items.find(x=>x.id===r.data.id);
    if(!found){r.unknown=true;r.rowStatus.textContent='此申请已不在审核列表，请手动刷新列表。';r.retry.hidden=false;return;}
    renderRow(found,r.card);rows.get(found.id).rowStatus.textContent='本条状态已同步。';
   }catch{if(current())r.rowStatus.textContent='本条暂未核验，请稍后重试。';}
   finally{busy=false;if(current())setLocks()}
  }
  refresh.onclick=()=>void read();void read();
  return {dispose(){disposed=true;rows.clear();host.replaceChildren();},read};
 }
 window.SIDUOAdminFeatures={mount,mountGuestReview};
})();
