import assert from 'node:assert/strict';
import {generatePrivateKey,privateKeyToAccount} from 'viem/accounts';
import {recoverMessageAddress} from 'viem';
import {createIndependentReviewHandler} from './handler.mjs';
// Random synthetic local accounts only. No real wallet, no network, no persistent keys.
const reviewer=privateKeyToAccount(generatePrivateKey()),outsider=privateKeyToAccount(generatePrivateKey());
const actor=reviewer.address.toLowerCase(),badActor=outsider.address.toLowerCase(),origin='https://siduoprotocol.com';
let now=Date.now(),nonce='c0000000-0000-4000-8000-000000000001',expires=now+240000,used=false,tokenHash=null,revoked=false,forceInvalidMessage=false,forceInvalidPayout=false,forceInvalidExpiry=false,calls=[];
const order='c0000000-0000-4000-8000-000000000002',buyer='0x'+'1'.repeat(40),seller='0x'+'2'.repeat(40),tx='0x'+'a'.repeat(64),tx2='0x'+'b'.repeat(64);
function msg(a,n,e){return ['SIDUO 独立交易奖励审核登录 / Independent trade reward review sign-in','Domain: https://siduoprotocol.com','Scope: trade-reward-independent-review-v1','Chain ID: 56','Wallet: '+a,'Nonce: '+n,'Expires (UTC epoch seconds): '+Math.floor(e/1000),'Sign-in only. No transaction, approval, token transfer, allowance, custody or administrator permission.'].join('\n')}
const c=()=>({nonce,message:msg(actor,nonce,expires)+(forceInvalidMessage?' tampered':''),expires_at:new Date(expires).toISOString()});
const db=async(name,args)=>{
 calls.push([name,args]);const ok=args.h===tokenHash&&tokenHash!==null&&!revoked;
 if(name==='siduo_ir_challenge_issue')return {data:args.a===actor?c():null};
 if(name==='siduo_ir_challenge_read')return {data:args.a===actor&&args.n===nonce&&!used&&expires>now?c():null};
 if(name==='siduo_ir_challenge_consume'){if(args.a!==actor||args.n!==nonce||used)return{data:null};assert.match(args.h,/^[a-f0-9]{64}$/);used=true;tokenHash=args.h;return{data:{actor,expires_at:forceInvalidExpiry?'invalid':new Date(now+840000).toISOString()}}}
 if(name==='siduo_ir_queue')return {data:ok?{state:'review_only',payout_enabled:forceInvalidPayout,entries:[{order_id:order,side:'buyer',wallet:buyer,buyer,seller,so_amount:'1',asset:'USDT',gross_raw:'100000000000000000000',deposit_tx:tx,settlement_tx:tx2,beneficiary:'synthetic-private-id'}]}:null};
 if(name==='siduo_ir_review')return{data:ok?'approved':'blocked'};
 if(name==='siduo_ir_logout'){if(ok)revoked=true;return{data:ok}}
 return{error:'UNEXPECTED'};
};
const handler=createIndependentReviewHandler({origin,db,recoverAddress:recoverMessageAddress,now:()=>now});
const post=async(body,o=origin)=>{const r=await handler(new Request(origin+'/qa',{method:'POST',headers:{origin:o,'content-type':'application/json'},body:JSON.stringify(body)}));let j;try{j=await r.json()}catch{j=null}return [r.status,j]};
let n=0;const check=(x,why)=>{assert.ok(x,why);console.log('PASS',why);n++};
check((await post({op:'challenge',actor,chain:56},'https://other.invalid'))[0]===403,'wrong origin rejected');
check((await post({op:'challenge',actor,chain:1}))[0]===400,'wrong chain rejected');
check((await post({op:'challenge',actor,chain:56,scope:'admin'}))[0]===400,'unrecognized role field rejected');
check((await post({op:'challenge',actor:badActor,chain:56}))[0]===403,'unknown reviewer rejected');
const [status,issued]=await post({op:'challenge',actor,chain:56});check(status===200&&issued.message===msg(actor,nonce,expires),'exact scoped challenge');
const sigBad=await outsider.signMessage({message:issued.message});
check((await post({op:'signin',actor,chain:56,nonce,signature:sigBad}))[0]===403&&!used,'wrong signer rejected with nonce unconsumed');
const tampered=await reviewer.signMessage({message:issued.message+' other domain'});
check((await post({op:'signin',actor,chain:56,nonce,signature:tampered}))[0]===403&&!used,'different message rejected');
const sig=await reviewer.signMessage({message:issued.message});
forceInvalidMessage=true;
check((await post({op:'signin',actor,chain:56,nonce,signature:sig}))[0]===403&&!used,'tampered DB challenge rejected');forceInvalidMessage=false;
now=expires+1;check((await post({op:'signin',actor,chain:56,nonce,signature:sig}))[0]===403&&!used,'expired nonce rejected');
now=expires-1000;
const [s,auth]=await post({op:'signin',actor,chain:56,nonce,signature:sig});
check(s===200&&auth.actor===actor&&/^ir1\.[0-9a-f]{64}$/.test(auth.session)&&used,'actual EIP-191 signature accepted with scoped token');
check(tokenHash!==auth.session&&!JSON.stringify(calls).includes(auth.session),'only token hash passed to DB');
check((await post({op:'signin',actor,chain:56,nonce,signature:sig}))[0]===403,'nonce replay rejected');
check((await post({op:'queue',session:'generic-admin-token'}))[0]===400,'legacy generic admin session not accepted');
check((await post({op:'queue',session:'ir1.'+'0'.repeat(64)}))[0]===403,'forged token denied');
const [qs,qr]=await post({op:'queue',session:auth.session});
check(qs===200&&qr.entries.length===1&&!Object.hasOwn(qr.entries[0],'beneficiary'),'minimal queue output without private member ID');
forceInvalidPayout=true;check((await post({op:'queue',session:auth.session}))[0]===403,'unexpected payout-enabled response fails closed');forceInvalidPayout=false;
check((await post({op:'review',session:auth.session,order,side:'buyer',decision:'approved',ownership_checked:false}))[0]===400,'ownership attestation mandatory');
check((await post({op:'review',session:auth.session,order,side:'buyer',decision:'approved',ownership_checked:true,amount:100}))[0]===400,'caller may not supply payout amount');
const [rs,rr]=await post({op:'review',session:auth.session,order,side:'buyer',decision:'approved',ownership_checked:true});
check(rs===200&&rr.state==='approved'&&rr.payout_enabled===false,'review only; never returns payout permission');
check((await post({op:'payout',session:auth.session,order,side:'buyer'}))[0]===400,'payout operation absent');
check((await post({op:'create',session:auth.session,order}))[0]===400,'campaign create absent');
check((await post({op:'logout',session:auth.session}))[0]===200&&revoked,'logout revoked');
check((await post({op:'queue',session:auth.session}))[0]===403,'revoked token cannot queue');
nonce='c0000000-0000-4000-8000-000000000003';expires=now+220000;used=false;forceInvalidExpiry=true;
const re=await reviewer.signMessage({message:msg(actor,nonce,expires)});
check((await post({op:'signin',actor,chain:56,nonce,signature:re}))[0]===403,'invalid server session expiry fails closed');
console.log('TOTAL',n,'actual local EIP-191 signature and handler checks; zero chain transaction');
