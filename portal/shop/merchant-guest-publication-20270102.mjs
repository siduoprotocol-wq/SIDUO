const endpoint='https://iboscmmfdiqrmahbeeqg.supabase.co';
// Only an explicit public submission may change a published store name.
export function suggestedPublicStoreName(record,item,registeredName){
 const current=typeof record.store==='string'?record.store.trim():'';
 const own=typeof registeredName==='string'&&[...registeredName.trim()].length<=64?registeredName.trim():'';
 const product=typeof record.title==='string'&&record.title.trim()?record.title.trim():String(item?.title||'').trim();
 return own&&(!current||current===product)?own:current;
}
export async function mountGuestPublication({host,item,ctx,suggestedStoreName=''}){
 const d=host.ownerDocument,e=(t,v)=>{let x=d.createElement(t);if(v!==undefined)x.textContent=v;return x};
 let busy=false,record;
 const root=e('details'),summary=e('summary','游客公开展示设置'),body=e('div'),status=e('p');root.append(summary,body);status.setAttribute('role','status');body.append(status);host.append(root);
 async function request(op,data){if(!ctx.alive())throw Error('SESSION');await ctx.checkWallet();const s=ctx.getSession();if(!s)throw Error('SESSION');
 const r=await fetch(endpoint+'/functions/v1/wallet-guest-catalog',{method:'POST',headers:{apikey:ctx.publishableKey,'Content-Type':'application/json'},body:JSON.stringify({op,session:s.token,...data}),credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('请求未确认');const b=await r.json();await ctx.checkWallet();if(!ctx.alive()||ctx.getSession()!==s||!b.result)throw Error('SESSION');return b.result;}
 async function load(){if(busy||!ctx.alive())return;busy=true;status.textContent='正在查询…';try{record=await request('seller_read',{listing:item.id});if(!ctx.alive())return;if(typeof record.enabled!=='boolean'||!Number.isInteger(record.submission_revision)||!Number.isInteger(record.listing_revision))throw Error('FORMAT');draw();}catch{if(ctx.alive())status.textContent='暂时无法读取公开展示设置。';}finally{busy=false}}
 function draw(){body.replaceChildren(status);status.textContent=!record.enabled?'游客浏览尚未开放。':record.visible?'已通过审核，可供游客浏览。':record.consented?'已提交，等待平台审核。':'本商品仍仅向会员展示。';
 if(!record.enabled&&!record.consented)return;
 const form=e('form');form.className='listing-form';const title=e('input'),description=e('textarea'),store=e('input'),photo=e('input');title.maxLength=100;title.required=true;title.value=record.title||item.title||'';description.maxLength=300;description.required=true;description.value=record.summary;store.maxLength=64;store.required=true;store.value=suggestedPublicStoreName(record,item,suggestedStoreName);photo.type='checkbox';photo.checked=record.cover_allowed===true;
 for(const [label,input] of [['游客展示商品名称',title],['简短公开介绍（不填写联系方式、账号或个人资料）',description],['公开店铺名称（不是商品名）',store],['允许公开当前商品首张图片（图片也需审核）',photo]]){let l=e('label',label);l.append(input);form.append(l);}
 if(suggestedStoreName)form.append(e('p','店铺名称将显示在独立商城顶部。新设置自动带入登记店名；修改已公开的店名需要重新提交审核。'));
 const submit=e('button','同意公开并提交审核'),withdraw=e('button','立即撤销公开授权');submit.type='submit';withdraw.type='button';submit.disabled=!record.enabled||!record.listing_approved;form.append(submit);body.append(form);if(record.consented)body.append(withdraw);
 async function act(consent){if(busy||!ctx.alive())return;if(!window.confirm(consent?'确认向任何互联网访客公开上述商品资料，并提交平台审核？':'确认撤销此商品的游客展示授权？原会员商品不变。'))return;busy=true;submit.disabled=withdraw.disabled=true;
 try{await request('seller_submit',{listing:item.id,publication:crypto.randomUUID(),listingRevision:record.listing_revision,submissionRevision:record.submission_revision,title:consent?title.value.trim():'',summary:consent?description.value.trim():'',store:consent?store.value.trim():'',consent,allowCover:consent&&photo.checked});status.textContent='已处理，重新读取设置…';}catch{status.textContent='结果未确认，请先重新读取。';}finally{busy=false;await load();}}
 form.onsubmit=ev=>{ev.preventDefault();void act(true)};withdraw.onclick=()=>void act(false);
 }
 root.addEventListener('toggle',()=>{if(root.open)void load()});
}
