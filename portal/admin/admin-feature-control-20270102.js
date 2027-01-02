(() => {
 'use strict';
 const labels={member:'会员服务',commerce:'商城体验',merchant:'商家经营',engagement:'互动与运营'};
 const valid=x=>x&&/^[a-z][a-z0-9_]{1,47}$/.test(x.key)&&typeof x.label==='string'&&x.label.length>0&&x.label.length<=64&&Object.hasOwn(labels,x.category)&&typeof x.installed==='boolean'&&typeof x.enabled==='boolean'&&(!x.enabled||x.installed)&&Number.isSafeInteger(x.revision)&&x.revision>=0;
 function mount({host,request,alive,confirmChange=window.confirm,makeId=()=>crypto.randomUUID()}){
  const d=host.ownerDocument,e=(tag,t)=>{const q=d.createElement(tag);if(t!==undefined)q.textContent=t;return q};let disposed=false,busy=false,seq=0;
  const rowbox=e('div'),status=e('p','正在读取功能开关…'),refresh=e('button','刷新开关');
  refresh.type='button';status.setAttribute('role','status');host.replaceChildren(refresh,status,rowbox);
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
 window.SIDUOAdminFeatures={mount};
})();
