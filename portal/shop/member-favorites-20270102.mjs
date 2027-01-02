const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[a-f0-9]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function mountFavorites({root,host,request,alive,onFlags=()=>{},openProduct,openStore,notice=()=>{}}){
 const d=host.ownerDocument,e=(tag,t)=>{const x=d.createElement(tag);if(t!==undefined)x.textContent=t;return x};
 let disposed=false,busy=false,loading=false,flags={product:false,store:false},items=[],seen=new Map();
 const status=e('p'),list=e('div'),refresh=e('button','刷新收藏');refresh.type='button';status.setAttribute('role','status');host.replaceChildren(refresh,status,list);
 const current=()=>!disposed&&alive()&&host.isConnected;
 function find(kind,id){return items.find(x=>x.kind===kind&&x.id===id)}
 function setButton(btn,kind,id){const yes=!!find(kind,id);btn.hidden=!flags[kind];btn.disabled=busy||loading;btn.setAttribute('aria-pressed',String(yes));const txt=yes?'♥ 已收藏':'♡ 收藏'+(kind==='product'?'商品':'店铺');if(btn.textContent!==txt)btn.textContent=txt;}
 function scan(){if(!current())return;for(const [node,b] of seen)if(!node.isConnected){seen.delete(node);b.remove()}
  for(const node of root.querySelectorAll('[data-favorite-kind][data-favorite-id]')){const k=node.dataset.favoriteKind,id=node.dataset.favoriteId;if(!Object.hasOwn(flags,k)||!uuid.test(id)||seen.has(node))continue;
   if(!flags[k])continue;
   const b=e('button');b.type='button';b.className='favorite-action';b.onclick=()=>void change(k,id,!find(k,id));seen.set(node,b);node.append(b);
  }
  for(const [node,b] of seen)setButton(b,node.dataset.favoriteKind,node.dataset.favoriteId);
 }
 function draw(){if(!current())return;onFlags({...flags});scan();const groups=[];
  for(const kind of ['product','store']){if(!flags[kind])continue;const g=e('section');g.className='favorite-group';g.append(e('h3',kind==='product'?'商品收藏':'店铺收藏'));const selected=items.filter(x=>x.kind===kind);
   if(!selected.length)g.append(e('p','还没有收藏。'));
   for(const x of selected){const c=e('article');c.className='card';c.append(e('h4',x.title),e('p',!x.viewable?'暂不可查看':x.available?'可查看':'暂无库存，仍可查看详情'));
    const open=e('button',kind==='store'?'进入店铺':'查看商品'),remove=e('button','取消收藏');open.type=remove.type='button';open.disabled=busy||!x.viewable;remove.disabled=busy;open.onclick=()=>{if(current()&&!busy)(kind==='store'?openStore:openProduct)(x.id)};remove.onclick=()=>void change(kind,x.id,false);c.append(open,remove);g.append(c);
   }
   groups.push(g);
  }
  list.replaceChildren(...groups);
 }
 function accept(r){if(typeof r?.product_enabled!=='boolean'||typeof r?.store_enabled!=='boolean'||!Array.isArray(r.items)||r.items.length>200||r.items.some(x=>!['product','store'].includes(x.kind)||!uuid.test(x.id)||typeof x.title!=='string'||typeof x.viewable!=='boolean'||typeof x.available!=='boolean'))throw Error('FORMAT');flags={product:r.product_enabled,store:r.store_enabled};items=r.items.filter(x=>flags[x.kind]);}
 async function read(){if(!current()||loading||busy)return;loading=true;refresh.disabled=true;status.textContent='正在读取收藏…';scan();
  try{const r=await request('list',{});if(!current())return;accept(r);status.textContent='';}catch{if(current()){flags={product:false,store:false};items=[];status.textContent='收藏暂未读取，请稍后重试。';}}
  finally{loading=false;if(current()){refresh.disabled=false;draw();}}
 }
 async function change(kind,id,want){if(!current()||busy||loading||!flags[kind])return;busy=true;draw();status.textContent='正在保存…';
  try{const r=await request('set',{kind,id,saved:want});if(!current())return;if(r?.saved!==want)throw Error('FORMAT');notice(want?'已收藏。':'已取消收藏。');}catch{if(current())notice('收藏操作结果未确认，正在重新读取。');}finally{busy=false;if(current())await read();}
 }
 const observer=new MutationObserver(()=>scan());observer.observe(root,{childList:true,subtree:true});
 refresh.onclick=()=>void read();void read();
 return {read,dispose(){disposed=true;observer.disconnect();for(const b of seen.values())b.remove();seen.clear();host.replaceChildren();}};
}
