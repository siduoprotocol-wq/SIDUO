// CLOSED CANDIDATE. The authenticated order API alone decides if proof is required.
const REF=/^[A-Za-z0-9][A-Za-z0-9._-]{5,95}$/;
export function digitalProofReference(value){
 const ref=String(value??'').trim();
 if(!REF.test(ref))throw Error('请填写6至96位真实服务凭证号（字母、数字、点、下划线或短横线），不要填写账号密码或验证码。');
 return ref;
}
function el(doc,tag,text){const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
export function renderDigitalProofInput({doc,host}){
 const label=el(doc,'label','实际交付凭证号'),input=el(doc,'input');input.type='text';input.maxLength=96;input.autocomplete='off';input.placeholder='请输入商家渠道真实成功凭证号';label.append(input);host.append(label,el(doc,'p','请先使用自己的渠道完成服务，再登记真实凭证。不要填写买家账号、手机号、验证码或密码。未确认成功请勿重复办理。'));return input;
}
export function renderDigitalProofStatus({doc,host,order}){
 if(order.digitalProofRequired!==true)return;
 if(typeof order.digitalProofRef==='string'&&REF.test(order.digitalProofRef))host.append(el(doc,'p','商家交付凭证：'+order.digitalProofRef));
 else host.append(el(doc,'p','商家交付凭证：待登记'));
}
