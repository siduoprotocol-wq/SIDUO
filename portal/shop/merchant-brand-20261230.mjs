const endpoint='https://iboscmmfdiqrmahbeeqg.supabase.co/functions/v1/wallet-merchant-brand';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const themes={'midnight-gold':'深蓝金色','ocean-blue':'海洋蓝','light-minimal':'浅色简约'};
const txt=(x,min,max)=>typeof x==='string'&&[...x].length>=min&&[...x].length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const errors={SESSION_REQUIRED:'登录已过期，请重新进入商城。',OWNER_REQUIRED:'仅店主可以修改本店。',PROFILE_CHANGED:'装修已更新，请先刷新后再修改。',INVALID_PROFILE:'请核对名称、标语、介绍和主题。',NOT_FOUND:'尚未开通独立店铺。'};
const el=(d,t,x)=>{const e=d.createElement(t);if(x!==undefined)e.textContent=x;return e;};
export function validBrand(p,store){return p?.store_id===store&&uuid.test(store??'')&&typeof p.is_owner==='boolean'&&Number.isInteger(p.revision)&&p.revision>=0&&txt(p.display_name,1,60)&&txt(p.tagline,0,100)&&txt(p.description,0,500)&&Object.hasOwn(themes,p.theme);}
export function makeBrandApi({getSession,checkWallet,publishableKey,fetcher=fetch}){
 return async body=>{
  const s=getSession();if(s?.role!=='member'||s.expiresAt<=Date.now()||!s.token)throw Error('SESSION_REQUIRED');
  await checkWallet();if(getSession()?.address!==s.address)throw Error('SESSION_REQUIRED');
  const r=await fetcher(endpoint,{method:'POST',headers:{apikey:publishableKey,'content-type':'application/json','x-siduo-shop-session':s.token},body:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)});
  const j=await r.json();await checkWallet();if(getSession()?.address!==s.address)throw Error('SESSION_REQUIRED');if(!r.ok)throw Error(j.error??'UNAVAILABLE');return j.profile;
 };
}
export async function loadStoreBrand({store,api}){const p=await api({op:'read',store});if(!validBrand(p,store))throw Error('UNAVAILABLE');return p}
function brandHero(d,p){const e=el(d,'div');e.className='storefront-hero brand-'+p.theme;const emblem=el(d,'div',[...p.display_name.trim()].slice(0,2).join('')||'SO');emblem.className='storefront-emblem';const inner=el(d,'div');const name=el(d,'h2',p.display_name);inner.append(el(d,'p','SIDUO / INDEPENDENT STORE'),name);if(p.tagline)inner.append(el(d,'p',p.tagline));if(p.description){const intro=el(d,'p',p.description);intro.className='brand-description';inner.append(intro)}e.append(emblem,inner);return e}
export async function mountBrandEditor({host,store,api,alive,onSaved=()=>{}}){
 const d=host.ownerDocument;const status=el(d,'p','正在读取本店装修…');host.replaceChildren(status);if(!alive())return;
 let profile;try{profile=await loadStoreBrand({store,api});if(!alive())return;if(!profile.is_owner)throw Error('OWNER_REQUIRED')}catch(e){if(alive())status.textContent=errors[e.message]??'店铺装修暂未读取，不影响现有经营。';return}
 const section=el(d,'section');section.className='merchant-orders-summary';section.append(el(d,'h3','专属店铺装修'),el(d,'p','品牌名称、标语、介绍和主题仅影响你的独立店铺门面，不修改商品、价格、钱包、收款地址或平台费。'));
 const form=el(d,'form');form.className='listing-form brand-editor';const fields={};
 for(const [key,label,max,value] of [['display','品牌名称',60,profile.display_name],['tagline','店铺标语',100,profile.tagline],['description','店铺介绍',500,profile.description]]){
  const f=el(d,key==='description'?'textarea':'input'),l=el(d,'label',label);f.value=value;f.maxLength=max;f.required=key==='display';f.setAttribute('aria-label',label);l.append(f);form.append(l);fields[key]=f;
 }
 const sel=el(d,'select'),label=el(d,'label','店铺主题');for(const [key,name] of Object.entries(themes)){const o=el(d,'option',name);o.value=key;sel.append(o)}sel.value=profile.theme;label.append(sel);form.append(label);
 const preview=el(d,'div');preview.className='brand-preview';const save=el(d,'button','保存店铺装修');save.type='submit';
 function readForm(){return {display:fields.display.value.trim(),tagline:fields.tagline.value.trim(),description:fields.description.value.trim(),theme:sel.value}}
 function update(){const p=readForm();preview.replaceChildren(brandHero(d,{display_name:p.display||'我的独立店铺',tagline:p.tagline,description:p.description,theme:Object.hasOwn(themes,p.theme)?p.theme:'midnight-gold'}))}
 for(const f of Object.values(fields))f.addEventListener('input',update);sel.addEventListener('change',update);
 const message=el(d,'p','');message.setAttribute('role','status');form.append(save,message);section.append(form,el(d,'h4','顾客门面预览'),preview);host.replaceChildren(section);update();
 let busy=false;
 form.onsubmit=async ev=>{ev.preventDefault();if(busy||!alive())return;const v=readForm();if(!txt(v.display,1,60)||!txt(v.tagline,0,100)||!txt(v.description,0,500)||!Object.hasOwn(themes,v.theme)){message.textContent='请核对填写内容。';return}
  busy=true;save.disabled=true;try{const p=await api({op:'save',store,expected:profile.revision,...v});if(!alive())return;if(!validBrand(p,store)||!p.is_owner||p.revision!==profile.revision+1)throw Error('UNAVAILABLE');profile=p;fields.display.value=p.display_name;fields.tagline.value=p.tagline;fields.description.value=p.description;sel.value=p.theme;update();message.textContent='店铺装修已保存，顾客重新打开本店即可查看。';onSaved(p)}
  catch(e){if(alive())message.textContent=errors[e.message]??'未确认保存，请刷新核对。'}finally{busy=false;if(alive())save.disabled=false}
 };
}
export function applyBrand({hero,name,emblem,info,description,profile}){if(!validBrand(profile,profile?.store_id))return false;hero.classList.remove(...Object.keys(themes).map(x=>'brand-'+x));hero.classList.add('brand-'+profile.theme);name.textContent=profile.display_name;emblem.textContent=[...profile.display_name.trim()].slice(0,2).join('')||'SO';if(profile.tagline)info.textContent=profile.tagline;description.textContent=profile.description;description.hidden=!profile.description;return true}
