const endpoint='https://iboscmmfdiqrmahbeeqg.supabase.co/functions/v1/wallet-merchant-showcase';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const txt=(v,min,max)=>typeof v==='string'&&[...v].length>=min&&[...v].length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const photo=(v,max)=>typeof v==='string'&&(v===''||v.length>=40&&v.length<=max&&v.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(v));
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const categories=v=>plain(v)&&Object.keys(v).length<=50&&Object.entries(v).every(([k,x])=>uuid.test(k)&&txt(x,1,30)&&x===x.trim())&&new Set(Object.values(v)).size<=12;
const featured=v=>Array.isArray(v)&&v.length<=3&&v.every(x=>typeof x==='string'&&uuid.test(x))&&new Set(v).size===v.length;
const validData=v=>txt(v.announcement,0,240)&&photo(v.logo,48000)&&photo(v.banner,120000)&&categories(v.categories)&&featured(v.featured);
export function validShowcase(p,store){return p?.store_id===store&&uuid.test(store??'')&&typeof p.is_owner==='boolean'&&Number.isInteger(p.revision)&&p.revision>=0&&validData(p)&&Array.isArray(p.products)&&p.products.length<=50&&p.products.every(x=>plain(x)&&uuid.test(x.id??'')&&txt(x.title,1,100))&&(p.is_owner||!p.products.length)}
export function makeShowcaseApi({getSession,checkWallet,publishableKey,fetcher=fetch}){
 return async body=>{
  const s=getSession();if(s?.role!=='member'||s.expiresAt<=Date.now()||!s.token)throw Error('SESSION_REQUIRED');
  await checkWallet();if(getSession()!==s)throw Error('SESSION_REQUIRED');
  const r=await fetcher(endpoint,{method:'POST',headers:{apikey:publishableKey,'content-type':'application/json','x-siduo-shop-session':s.token},body:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(18000)});
  const j=await r.json();await checkWallet();if(getSession()!==s)throw Error('SESSION_REQUIRED');if(!r.ok)throw Error(j.error??'UNAVAILABLE');return j.profile;
 };
}
export async function loadShowcase({store,api}){const p=await api({op:'read',store});if(!validShowcase(p,store))throw Error('UNAVAILABLE');return p}
const el=(d,t,v)=>{const e=d.createElement(t);if(v!==undefined)e.textContent=v;return e;}
function image(d,data,alt){const e=el(d,'img');e.src='data:image/webp;base64,'+data;e.alt=alt;e.decoding='async';return e;}
export function renderShowcase({host,profile}){
 if(!validShowcase(profile,profile?.store_id))return false;const d=host.ownerDocument,children=[];
 if(profile.banner){const b=image(d,profile.banner,'店铺横幅');b.className='showcase-banner';children.push(b)}
 if(profile.logo||profile.announcement){const row=el(d,'div');row.className='showcase-announcement';if(profile.logo){const l=image(d,profile.logo,'店铺 Logo');l.className='showcase-logo';row.append(l)}
 if(profile.announcement){const box=el(d,'div');box.append(el(d,'strong','店铺公告'),el(d,'p',profile.announcement));row.append(box)}children.push(row)}
 host.replaceChildren(...children);host.hidden=!children.length;return true;
}
export function organizeProducts(items,profile){
 const allowed=new Set(items.map(x=>x.id));const pins=(profile?.featured??[]).filter(x=>allowed.has(x));const map=profile?.categories??{};
 const order=[...pins,...items.map(x=>x.id).filter(x=>!pins.includes(x))];
 return {order,pins,categoryById:Object.fromEntries(items.filter(x=>typeof map[x.id]==='string'&&map[x.id]).map(x=>[x.id,map[x.id]])),categories:[...new Set(items.map(x=>map[x.id]).filter(x=>typeof x==='string'&&x))].sort((a,b)=>a.localeCompare(b,'zh-CN'))};
}
async function decodeImage(file){
 if(typeof createImageBitmap==='function')try{const bitmap=await createImageBitmap(file);return {source:bitmap,width:bitmap.width,height:bitmap.height,close:()=>bitmap.close()}}catch{}
 const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();return {source:img,width:img.naturalWidth,height:img.naturalHeight,close:()=>URL.revokeObjectURL(url)}}catch(e){URL.revokeObjectURL(url);throw e}
}
export async function encodeShowcaseImage(file,kind,d=document){
 if(!file||file.size>10*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('IMAGE_TYPE');
 const src=await decodeImage(file);try{
  if(!src.width||!src.height||src.width*src.height>24000000)throw Error('IMAGE_SIZE');
  const max=kind==='logo'?48000:120000,cap=kind==='logo'?320:1280,height=kind==='logo'?320:520;
  const canvas=d.createElement('canvas');let scale=Math.min(1,cap/src.width,height/src.height);
  for(let round=0;round<5;round++,scale*=0.8){
   canvas.width=Math.max(1,Math.round(src.width*scale));canvas.height=Math.max(1,Math.round(src.height*scale));
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('IMAGE_SIZE');ctx.drawImage(src.source,0,0,canvas.width,canvas.height);
   for(const quality of [0.84,0.7,0.55]){
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality));if(!blob||blob.type!=='image/webp'||Math.ceil(blob.size/3)*4>max)continue;
    const bytes=await blob.arrayBuffer();let s='';for(const b of new Uint8Array(bytes))s+=String.fromCharCode(b);const v=btoa(s);if(photo(v,max))return v;
   }
  }
  throw Error('IMAGE_SIZE');
 }finally{src.close()}
}
const errors={SESSION_REQUIRED:'登录已过期，请重新进入商城。',OWNER_REQUIRED:'只能经营自己的店铺。',PROFILE_CHANGED:'店铺已更新，请刷新后重试。',INVALID_SHOWCASE:'请检查公告、图片、分类和置顶商品。',NOT_FOUND:'尚未开通独立店铺。',IMAGE_TYPE:'请选择不超过10MB的 JPG、PNG 或 WebP 图片。',IMAGE_SIZE:'图片过大或无法转换，请更换图片。'};
export async function mountShowcaseEditor({host,store,api,alive,encode=encodeShowcaseImage,onSaved=()=>{}}){
 const d=host.ownerDocument,loading=el(d,'p','正在读取独立店专属功能…');host.replaceChildren(loading);
 let p;try{p=await loadShowcase({store,api});if(!alive())return;if(!p.is_owner)throw Error('OWNER_REQUIRED')}catch(e){if(alive())loading.textContent=errors[e.message]??'独立店展示设置暂未读取。';return}
 const section=el(d,'section');section.className='merchant-orders-summary showcase-editor';
 section.append(el(d,'h3','独立店专属经营设置'),el(d,'p','自定义门面、公告、商品分类和精选推荐，仅影响独立店，不改变公共商城商品、库存、价格或订单。未达开店门槛时可保留草稿，恢复营业后才展示。'));
 const form=el(d,'form');form.className='listing-form brand-editor';
 const announcement=el(d,'textarea'),al=el(d,'label','店铺公告（240字以内）');announcement.maxLength=240;announcement.value=p.announcement;al.append(announcement);form.append(al);
 const state={logo:p.logo,banner:p.banner};const preview=el(d,'div');preview.className='showcase-preview';let busy=false,processing=0;
 const save=el(d,'button','保存独立店专属设置');save.type='submit';const message=el(d,'p');message.setAttribute('role','status');
 const refresh=()=>{save.disabled=busy||processing>0;renderShowcase({host:preview,profile:{...p,announcement:announcement.value.trim(),logo:state.logo,banner:state.banner}})};
 for(const [kind,name] of [['logo','店铺 Logo'],['banner','店铺横幅']]){
   const label=el(d,'label',name+'（JPG / PNG / WebP，自动压缩）'),input=el(d,'input');input.type='file';input.accept='image/jpeg,image/png,image/webp';label.append(input);
   const remove=el(d,'button','移除'+name);remove.type='button';remove.onclick=()=>{if(busy||processing)return;state[kind]='';input.value='';refresh()};
   input.onchange=async()=>{const file=input.files?.[0];if(!file||busy)return;processing++;input.disabled=true;refresh();message.textContent='正在处理'+name+'…';try{const raw=await encode(file,kind,d);if(!alive())return;if(!photo(raw,kind==='logo'?48000:120000))throw Error('IMAGE_SIZE');state[kind]=raw;message.textContent=name+'已准备，保存后生效。'}catch(e){if(alive())message.textContent=errors[e.message]??'图片无法处理，请更换。'}finally{processing--;input.disabled=false;input.value='';if(alive())refresh()}};
   form.append(label,remove);
 }
 const group=el(d,'details');group.open=true;group.append(el(d,'summary','商品分类与精选置顶（最多3件）'));
 const categoryInputs={},checked=new Set(p.featured);
 if(!p.products.length)group.append(el(d,'p','暂无已审核商品。商品通过审核后，可在这里设置分类与精选。'));
 for(const product of p.products){
   const row=el(d,'div');row.className='showcase-product-row';row.append(el(d,'strong',product.title));
   const l=el(d,'label','店铺分类（可留空）'),input=el(d,'input');input.maxLength=30;input.placeholder='例如 AI 服务 / 数字工具';input.value=p.categories[product.id]??'';l.append(input);categoryInputs[product.id]=input;
   const pinLabel=el(d,'label','精选置顶'),pin=el(d,'input');pin.type='checkbox';pin.checked=checked.has(product.id);pinLabel.prepend(pin);
   pin.onchange=()=>{if(pin.checked&&checked.size>=3&&!checked.has(product.id)){pin.checked=false;message.textContent='最多精选3件商品。';return}if(pin.checked)checked.add(product.id);else checked.delete(product.id)};
   row.append(l,pinLabel);group.append(row)
 }
 form.append(group,save,message,el(d,'h4','门面预览'),preview);section.append(form);host.replaceChildren(section);announcement.addEventListener('input',refresh);refresh();
 form.onsubmit=async ev=>{ev.preventDefault();if(busy||processing||!alive())return;
  const cats=Object.fromEntries(Object.entries(categoryInputs).map(([id,e])=>[id,e.value.trim()]).filter(([,v])=>v));
  const v={announcement:announcement.value.trim(),logo:state.logo,banner:state.banner,categories:cats,featured:[...checked]};
  if(!validData(v)){message.textContent='请检查公告、分类（最多12类）、图片或精选商品。';return}
  busy=true;refresh();try{const next=await api({op:'save',store,expected:p.revision,...v});if(!alive())return;if(!validShowcase(next,store)||!next.is_owner||next.revision!==p.revision+1)throw Error('UNAVAILABLE');p=next;message.textContent='独立店专属设置已保存。门槛达标时，顾客重新打开店铺即可查看。';onSaved(next)}
  catch(e){if(alive())message.textContent=errors[e.message]??'未确认保存，请刷新核对。'}finally{busy=false;if(alive())refresh()}
 }
}
