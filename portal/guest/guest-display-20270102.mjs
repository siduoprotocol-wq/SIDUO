const endpoint='https://iboscmmfdiqrmahbeeqg.supabase.co',key='sb_publishable_7cgdLQ94jjtyKlFRC-FV7A_Kne79Z7e';
const d=document,e=id=>d.getElementById(id),node=(tag,text,klass)=>{const x=d.createElement(tag);x.textContent=text;if(klass)x.className=klass;return x};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
let items=[],filter='all',cursor=null,loaded=false,inflight=false,epoch=0,selected=null,storeFilter=null,activeStore=null,activeStoreName=null;
const tabs=['home','mall','messages','ecosystem','mine'];
const panes={home:'homeView',mall:'catalogHero',messages:'guestMessages',ecosystem:'guestEcosystem',mine:'guestMine'};
function setApp(tab,detail=false){for(const name of tabs)e(panes[name]).hidden=name!==tab||(tab==='mall'&&(detail||Boolean(activeStore&&!activeStoreName)));for(const a of d.querySelectorAll('[data-app-tab]'))a.setAttribute('aria-current',a.dataset.appTab===tab?'page':'false');}

async function request(body){const r=await fetch(endpoint+'/functions/v1/wallet-guest-catalog',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error('read');return r.json()}
async function page(limit,after,store=null){const v=await request(store?{op:'store_page',store,limit,after}:{op:'display_page',limit,after});if(typeof v.enabled!=='boolean'||!Array.isArray(v.items)||v.items.some(x=>!uuid.test(x.id)||(!store&&typeof x.display_only!=='boolean'))||(store&&!(v.store===store&&typeof v.name==='string'&&v.name.trim().length>0||v.store===null&&v.items.length===0)))throw Error('format');return v}
const loginHref=store=>'/portal/member/?entry=login&v=app-entry-audit-20270102-2027&siduo-view='+encodeURIComponent(store?'store:'+store:'mall');
function updateStoreHeader(){const store=activeStore;e('guestCatalogTitle').textContent=store?(activeStoreName||''):'逛商城';if(store)e('catalogHero').hidden=!activeStoreName||location.hash!=='#store='+store;e('guestCatalogCaption').textContent=store?'浏览本店公开商品。':'浏览经过商家授权与平台审核的商品。';e('guestStoreActions').hidden=!store;e('guestStoreLogin').href=loginHref(store);e('detailLogin').href=loginHref(store);e('closedLogin').href=loginHref(store);const link=d.querySelector('.login');if(link)link.href=store?loginHref(store):'/portal/member/?entry=login&v=app-entry-audit-20270102-2027';}
function bindStore(next){if(activeStore!==next){activeStore=next;activeStoreName=null;items=[];cursor=null;loaded=false;inflight=false;filter='all';storeFilter=null;e('query').value='';for(const c of d.querySelectorAll('[data-filter]'))c.setAttribute('aria-pressed',String(c.dataset.filter==='all'))}updateStoreHeader()}
function productHash(id){return activeStore?'store='+activeStore+'&product='+id:'product='+id}
// The existing public catalog uses ordered UUIDv4 pagination. Compute the
// immediately preceding UUIDv4, preserving version and variant, for a one-row
// lookup. Never expose a row with a different public ID, even when withdrawn.
export function previousPublicId(id){
 if(!uuid.test(id))throw Error('id');
 const s=id.replaceAll('-','');
 const prefix=BigInt('0x'+s.slice(0,12)+s.slice(13,16));
 const variant=BigInt(parseInt(s[16],16)-8);
 const suffix=BigInt('0x'+s.slice(17));
 const packed=(prefix<<62n)|(variant<<60n)|suffix;
 if(packed===0n)return null;
 const v=packed-1n,p=(v>>62n).toString(16).padStart(15,'0'),q=(Number((v>>60n)&3n)+8).toString(16)+(v&((1n<<60n)-1n)).toString(16).padStart(15,'0');
 return p.slice(0,8)+'-'+p.slice(8,12)+'-4'+p.slice(12)+'-'+q.slice(0,4)+'-'+q.slice(4);
}
async function cover(x,host){host.dataset.coverId=x.id;if(!x.has_cover)return;try{const v=await request({op:x.display_only===true?'display_cover':'cover',id:x.id});if(!host.isConnected||host.dataset.coverId!==x.id||typeof v.image!=='string'||v.image.length>64000||!/^[A-Za-z0-9+/]+={0,2}$/.test(v.image))return;const img=d.createElement('img');img.alt=x.title;img.src='data:image/webp;base64,'+v.image;img.loading='lazy';img.decoding='async';host.replaceChildren(img)}catch{}}
const prices=x=>[['price_so','SO'],['price_usdt','USDT'],['price_usdc','USDC']].filter(([k])=>typeof x[k]==='string').map(([k,v])=>x[k].replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')+' '+v).join(' / ')||'以正式商城报价为准';
function hideDetail(){selected=null;e('detail').hidden=true;e('cover').dataset.coverId='';e('cover').replaceChildren();e('shareStatus').textContent='';e('storeOpenStatus').textContent='';e('shareLink').hidden=true;e('shareLink').value=''}
function status(message,back=false,login=false){e('state').textContent=message;e('returnCatalog').hidden=!back;e('closedLogin').hidden=!login}
function detail(x){selected=x;e('catalog').hidden=true;e('detail').hidden=false;status('');e('title').textContent=x.title;e('type').textContent=x.fulfillment==='digital'?'生活服务 · 无需物流':'实物商品 · 物流配送';e('cover').replaceChildren();void cover(x,e('cover'));e('price').replaceChildren(node('p',prices(x),'price'));e('summary').textContent=x.summary;e('store').textContent='商家：'+x.store;const pending=x.display_only===true;e('detailLogin').hidden=pending;e('detailAvailability').hidden=!pending;e('detailPurchaseNote').hidden=pending;e('back').focus();}
function productCard(x){const card=node('button','','product');card.type='button';const photo=node('div','','photo');card.append(photo);if(x.has_cover)void cover(x,photo);card.append(node('span',x.fulfillment==='digital'?'生活服务':'实物商品','type'),node('b',x.title),node('span',prices(x),'price'),node('span',x.store,'store'),...(x.display_only===true?[node('span','暂不可购买','guest-display-only')]:[]),node('span','查看详情 →','store'));card.onclick=()=>{location.hash=productHash(x.id)};return card}
function render(){const q=e('query').value.trim().toLowerCase(),list=items.filter(x=>(filter==='all'||filter===x.fulfillment)&&(!storeFilter||x.store===storeFilter)&&(!q||(x.title+' '+x.store+' '+x.summary).toLowerCase().includes(q)));e('products').replaceChildren(...list.map(productCard));e('count').textContent=list.length?'当前已加载 '+list.length+' 件匹配商品':q||storeFilter?'当前加载商品中没有匹配结果':'暂无可公开浏览的商品';e('more').hidden=cursor===null;e('more').disabled=inflight;}
function backToCatalog(){history.replaceState(null,'',location.pathname+location.search+'#'+(activeStore?'store='+activeStore:'mall'));void route()}
function closed(){items=[];cursor=null;loaded=false;if(activeStore){activeStoreName=null;updateStoreHeader();}e('catalog').hidden=true;hideDetail();status('游客浏览暂未开放，请从会员中心进入。',Boolean(activeStore),true)}
async function load(more=false){
 if(inflight&&more)return;const gen=++epoch,store=activeStore;inflight=true;e('catalog').hidden=true;hideDetail();status(store?'正在读取店铺…':'正在读取商城…');
 try{
  const v=await page(24,more?cursor:null,store);if(gen!==epoch)return;
  if(!v.enabled){closed();return}
  if(store&&v.store!==store){items=[];cursor=null;loaded=false;activeStoreName=null;updateStoreHeader();status('本店暂无可公开浏览的商品。',true,true);return}
  if(store){activeStoreName=v.name;updateStoreHeader()}
  const seen=new Set(more?items.map(i=>i.id):[]);items=[...(more?items:[]),...v.items.filter(x=>!seen.has(x.id))];cursor=v.next;loaded=true;e('catalog').hidden=false;status('');render()
 }catch{if(gen===epoch){items=[];cursor=null;loaded=false;status('商品暂未读取，请稍后再试。',true,true)}}
 finally{if(gen===epoch){inflight=false;e('more').disabled=false}}
}
async function route(){
 const raw=location.hash.slice(1),storeMatch=/^store=([^&]+)(?:&product=([^&]+))?$/.exec(raw),productMatch=/^product=(.*)$/.exec(raw);
 const store=storeMatch&&uuid.test(storeMatch[1])?storeMatch[1]:null;
 const id=storeMatch?storeMatch[2]:productMatch?.[1];
 bindStore(store);
 if(raw.startsWith('store=')&&!store){const gen=++epoch;setApp('mall');hideDetail();e('catalog').hidden=true;status('店铺链接无效，请返回商城。',true);return}
 if(!id){
  const tab=store||raw==='mall-digital'||raw==='mall-physical'?'mall':tabs.includes(raw)?raw:'home';setApp(tab);
  if(tab!=='mall'){const gen=++epoch;inflight=false;loaded=false;items=[];cursor=null;hideDetail();e('catalog').hidden=true;e('homeSelection').hidden=true;e('homeProducts').replaceChildren();status('');if(tab==='home'){try{const v=await page(4,null);if(gen!==epoch)return;if(v.enabled&&v.items.length){e('homeProducts').replaceChildren(...v.items.map(productCard));e('homeSelection').hidden=false}}catch{}}return}
  if(raw==='mall-digital'||raw==='mall-physical'){filter=raw.slice(5);storeFilter=null;e('query').value='';for(const c of d.querySelectorAll('[data-filter]'))c.setAttribute('aria-pressed',String(c.dataset.filter===filter))}
  e('homeSelection').hidden=true;e('homeProducts').replaceChildren();
  if(loaded){++epoch;inflight=false;hideDetail();e('catalog').hidden=false;status('');render();}else void load();return
 }
 setApp('mall',true);e('homeSelection').hidden=true;e('homeProducts').replaceChildren();const gen=++epoch;inflight=false;e('catalog').hidden=true;hideDetail();
 if(!uuid.test(id)){status('商品链接无效，请返回商城。',true);return}
 status('正在读取商品…',true);try{const v=await page(1,previousPublicId(id),store);if(gen!==epoch)return;if(!v.enabled){closed();return}if(store&&v.store!==store){activeStoreName=null;updateStoreHeader();status('本店暂不可公开浏览。',true,true);return}
 if(store){activeStoreName=v.name;updateStoreHeader()}
 const x=v.items.find(r=>r.id===id);if(!x){status('该商品暂不可公开浏览，请返回商城。',true);return}detail(x)
 }catch{if(gen===epoch)status('商品暂未读取，请稍后再试。',true,true)}
}
e('query').oninput=()=>{storeFilter=null;render()};for(const b of d.querySelectorAll('[data-filter]'))b.onclick=()=>{filter=b.dataset.filter;for(const c of d.querySelectorAll('[data-filter]'))c.setAttribute('aria-pressed',String(c===b));render()};e('more').onclick=()=>load(true);e('back').onclick=backToCatalog;e('returnCatalog').onclick=()=>{if(activeStore&&!activeStoreName){location.hash='mall';return;}backToCatalog()};e('storeSearch').onclick=async()=>{if(!selected)return;if(activeStore){backToCatalog();return}const current=selected.id,gen=epoch;e('storeOpenStatus').textContent='';try{const v=await request({op:'store_lookup',id:current});if(gen!==epoch||selected?.id!==current)return;if(v.enabled&&typeof v.store==='string'&&uuid.test(v.store)){location.hash='store='+v.store;return}e('storeOpenStatus').textContent='该商家暂无公开独立店铺。'}catch{if(gen===epoch&&selected?.id===current)e('storeOpenStatus').textContent='店铺暂未读取，请稍后再试。'}};

e('share').onclick=async()=>{if(!selected)return;const url=location.origin+location.pathname+'#'+productHash(selected.id);e('shareLink').value=url;e('shareLink').hidden=false;try{if(navigator.share){await navigator.share({title:selected.title,url});e('shareStatus').textContent='分享菜单已关闭。';return}if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);e('shareStatus').textContent='商品链接已复制，可分享给好友。';return}}catch{}e('shareStatus').textContent='可复制下方商品链接，好友无需登录即可查看。';e('shareLink').select()};
window.addEventListener('hashchange',route);void route();
