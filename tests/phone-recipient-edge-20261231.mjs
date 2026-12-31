import assert from 'node:assert/strict';
import {createRecipientCrypto} from '../supabase/functions/wallet-phone-recipient/recipient-crypto.mjs';
import {createPhoneRecipientHandler} from '../supabase/functions/wallet-phone-recipient/handler.mjs';
import {createAdminSessions} from '../supabase/functions/wallet-phone-recipient/admin-session.mjs';
const OR='https://example.test',API='https://synthetic.example.test',buyer='0x'+'1'.repeat(40),seller='0x'+'2'.repeat(40),admin='0x'+'3'.repeat(40),other='0x'+'4'.repeat(40);
const id='a0000000-0000-4000-8000-000000000001',request='a0000000-0000-4000-8000-000000000002',group='a0000000-0000-4000-8000-000000000003',order='a0000000-0000-4000-8000-000000000004',claim='a0000000-0000-4000-8000-000000000005';
const SECRET='synthetic-test-session-secret-only-12345678901234567890';
const mem=await createAdminSessions(SECRET,OR,API,Date.now,'member'),adm=await createAdminSessions(SECRET,OR,API,Date.now,'admin');
const tokens={buyer:(await mem.issue(buyer)).token,seller:(await mem.issue(seller)).token,other:(await mem.issue(other)).token,admin:(await adm.issue(admin)).token};
const box=await createRecipientCrypto('ab'.repeat(32),API);let tests=0;
const ck=(x,msg)=>{assert.ok(x,msg);tests++};
const terms={kind:'recharge',ready:true,listingId:id,listingRevision:'4',groupId:group,groupRevision:'1',label:'30',targetKind:'phone',title:'mobile airtime',serviceRegion:'test',operator:'synthetic'};
let liveTerms={...terms},stored,fulfillment,paid=false,terminal=false,refund=false,delivered=false,completed=false,mode='ordinary',calls=[],denyRPC=false;
const rpc=async(name,a)=>{calls.push(name);if(denyRPC)throw Error('synthetic sensitive garbage +19999999999');
 if(name==='siduo_recipient_requirements_v1')return {data:liveTerms};
 if(name==='siduo_recipient_prepare_v1'){if(stored&&stored.p_fingerprint!==a.p_fingerprint)return{error:{message:'RECIPIENT_CONFLICT'}};stored=a;return {data:{status:'prepared'}}}
 if(name==='siduo_recipient_summary_v1')return {data:[{orderId:order,kind:'recharge',mode,processing:completed?'completed':'unclaimed',phone:'leak'}]};
 if(name==='siduo_recipient_claim_v1'){if(a.p_actor!==seller||!paid||terminal||refund||delivered)return {data:null};const status=fulfillment?'existing_claim':'claimed';fulfillment=claim;return {data:{status,claimId:claim}}}
 if(name==='siduo_recipient_complete_v1'){if(a.p_actor!==seller||a.p_claim!==claim||!paid||terminal||refund)return {data:null};if(completed)return{data:{status:'existing'}};completed=true;delivered=true;globalProof=a;return{data:{status:'declared'}}}
 if(name==='siduo_recipient_read_v1'){if(!stored||a.p_order!==order||![buyer,seller,admin].includes(a.p_actor))return {data:null};const role=a.p_actor===buyer?'buyer':a.p_actor===seller?'seller':'reviewer';const full=!terminal&&(role==='buyer'||role==='reviewer'&&paid||role==='seller'&&paid&&!refund&&!delivered&&fulfillment);return {data:{status:'ok',orderId:order,requestId:request,listingId:id,buyer,qty:1,asset:'SO',terms:liveTerms,kind:'recharge',mode,role,paid,terminal,refund,delivered,fulfillmentState:completed?'completed':fulfillment?'claimed':'unclaimed',claimId:role==='seller'?fulfillment:null,keyId:full?'v1':null,iv:full?stored.p_iv:null,ciphertext:full?stored.p_ciphertext:null,proofIv:completed&&!terminal?globalProof.p_iv:null,proofCiphertext:completed&&!terminal?globalProof.p_ciphertext:null}}}
 throw Error('unexpected')
};
let globalProof;
const handler=createPhoneRecipientHandler({origin:OR,verifyMember:t=>mem.verify(t),verifyAdmin:t=>adm.verify(t),rpc,cryptoBox:box});
async function call(role,b,{origin=OR,token,method='POST',raw}={}){const headers={origin,'content-type':'application/json','x-siduo-shop-session':token??tokens[role]??''};const r=await handler(new Request(OR,{method,headers,body:method==='POST'?(raw??JSON.stringify(b)):undefined}));let j=null;try{j=await r.json()}catch{}return{status:r.status,j,headers:r.headers}}
const prep={op:'prepare',listingId:id,requestId:request,qty:1,asset:'SO',listingRevision:'4',groupRevision:'1',phone:'+19999999999'};
const read={op:'read',orderId:order},cl={op:'claim',orderId:order},co={op:'complete',orderId:order,claimId:claim,provider:'Synthetic telco',receiptRef:'TEST-123'};
let r=await call('buyer',prep,{origin:'https://evil.test'});ck(r.status===403&&!calls.length,'cors');
r=await call('buyer',prep,{token:'forged'});ck(r.status===401&&!calls.length,'session');
r=await call('admin',prep);ck(r.status===403&&!calls.length,'admin prepare denied');
r=await call('buyer',{...prep,phone:'123'});ck(r.status===400&&!calls.length,'E164');
r=await call('buyer',{...prep,qty:2});ck(r.status===400&&!calls.length,'qty fixed');
r=await call('buyer',{...prep,actor:seller});ck(r.status===400&&!calls.length,'extra fields');
r=await call('buyer',prep,{raw:'x'.repeat(5000)});ck(r.status===400&&!calls.length,'bounded');
liveTerms={...terms,ready:false};r=await call('buyer',prep);ck(r.status===409&&!stored,'gate closed');
liveTerms={...terms,targetKind:'account'};r=await call('buyer',prep);ck(r.status===409&&!stored,'account closed');
liveTerms={...terms,listingRevision:'5'};r=await call('buyer',prep);ck(r.status===409&&!stored,'stale');
liveTerms={...terms};r=await call('buyer',prep);ck(r.status===200&&stored.p_actor===buyer,'prepared');ck(!JSON.stringify(stored).includes(prep.phone),'phone encrypted');ck(stored.p_iv.length===16&&stored.p_fingerprint.length===64,'valid crypto');
const first=stored;r=await call('buyer',prep);ck(r.status===200&&first.p_fingerprint===stored.p_fingerprint&&first.p_iv!==stored.p_iv,'stable idempotency randomized nonce');
r=await call('buyer',{...prep,phone:'+18888888888'});ck(r.status===409,'conflict');
r=await call('seller',read);ck(r.status===200&&!r.j.result.phone,'unpaid seller hidden');r=await call('admin',read);ck(r.status===200&&!r.j.result.phone,'unpaid admin hidden');r=await call('buyer',read);ck(r.status===200&&r.j.result.phone===prep.phone&&r.headers.get('cache-control')==='no-store','buyer read');
r=await call('other',read);ck(r.status===403,'nonparty');
r=await call('seller',cl);ck(r.status===403,'unpaid claim');paid=true;
r=await call('seller',read);ck(r.status===200&&!r.j.result.phone,'paid but unclaimed hidden');
r=await call('seller',cl);ck(r.status===200&&r.j.result.status==='claimed','claim');
r=await call('seller',cl);ck(r.status===200&&r.j.result.status==='existing_claim'&&r.j.result.claimId===claim,'same claim');
r=await call('seller',read);ck(r.j.result.phone===prep.phone,'claimed phone');
r=await call('buyer',co);ck(r.status===403,'buyer cannot fulfill');
r=await call('seller',{...co,claimId:id});ck(r.status===403,'wrong claim');
refund=true;r=await call('seller',co);ck(r.status===403,'refund blocks');refund=false;
r=await call('seller',co);ck(r.status===200&&r.j.result.status==='declared','completed');
ck(!JSON.stringify(globalProof).includes(co.receiptRef),'proof encrypted');r=await call('seller',co);ck(r.j.result.status==='existing','same completion');
r=await call('buyer',read);ck(r.j.result.proof.receiptRef===co.receiptRef,'buyer proof');
r=await call('seller',read);ck(r.j.result.phone===undefined,'after delivery hidden');
r=await call('admin',read);ck(r.j.result.proof.receiptRef===co.receiptRef,'authorized reviewer proof');
terminal=true;r=await call('buyer',read);ck(r.j.result.phone===undefined&&r.j.result.proof===undefined,'terminal hidden');
r=await call('buyer',{op:'summary'});ck(r.status===200&&!JSON.stringify(r.j).includes('leak'),'summary redacted');
denyRPC=true;r=await call('buyer',{op:'requirements',listingId:id});ck(r.status===503&&!JSON.stringify(r.j).includes('19999999999'),'errors redacted');
const aad={a:1};const c=await box.seal('recipient',aad,{x:1});
await assert.rejects(()=>box.open('recipient',{a:2},c.iv,c.ciphertext));tests++;
const different=await createRecipientCrypto('ab'.repeat(32),'different-project');await assert.rejects(()=>different.open('recipient',aad,c.iv,c.ciphertext));tests++;
const tampered=(c.ciphertext[0]==='A'?'B':'A')+c.ciphertext.slice(1);await assert.rejects(()=>box.open('recipient',aad,c.iv,tampered));tests++;
await assert.rejects(()=>createRecipientCrypto('bad',API));tests++;
console.log('PASS',tests,'synthetic checks');
