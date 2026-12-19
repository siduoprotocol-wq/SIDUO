const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {parseHTML}=require('linkedom');
const dir=process.argv[2]||'output';
const html=fs.readFileSync(dir+'/index.html','utf8');
const source=fs.readFileSync(dir+'/admin-stage-checkout-review-20261219.js','utf8');
const receipt={receipt_key:{chainId:'56',txHash:'0x'+'a'.repeat(64),logIndex:'0'},order_id:'00000000-0000-0000-0000-000000000001',asset:'USDC',amount_minor:'100',recorded_at:'2026-12-19T00:00:00Z',observed_at:'2026-12-19T00:00:00Z',reason:'hold_unavailable'};
function setup(role){
 const {document,window}=parseHTML(html);
 let mode='success',signs=0,release,entered,nextMode;
 const calls=[];
 const $=id=>document.getElementById(id);
 $('confirm').close=()=>{};
 $('announcement-form').reset=()=>{};
 const provider={on(){},removeListener(){},request:async({method})=>{
  if(method==='eth_chainId')return '0x38';
  if(method==='personal_sign'){signs++;return 'test-signature'}
  return ['0x'+'a'.repeat(40)]
 }};
 window.SIDUOWalletPicker={create:()=>({current:()=>provider,hasChoices:()=>true})};
 const fetch=async(_url,options)=>{
  const req=JSON.parse(options.body);calls.push(req);
  if(mode==='pending'&&req.action==='checkout_review_read'){
    nextMode=undefined;entered?.();await new Promise(r=>release=r);
  }
  if(mode==='forbidden'&&req.action==='checkout_review_read')return {ok:false,status:403};
  if(mode==='failure'&&req.action==='checkout_review_read')return {ok:false,status:503};
  return {ok:true,json:async()=>({result:req.action==='admin_permissions'?{role}:{rows:mode==='empty'?[]:[receipt],next:null},
    session:{token:'test-session',expiresAt:Date.now()+10000},reward_ledger:true})};
 };
 vm.runInNewContext(source,{document,window,location:{origin:'https://staging.siduoprotocol.com'},fetch,crypto,
  TextEncoder,URL,AbortSignal,setTimeout:()=>1,clearTimeout(){}});
 return {$,calls,signs:()=>signs,setMode:value=>mode=value,awaitRequest:()=>new Promise(r=>entered=r),release:()=>release()};
}
(async()=>{
 const root=setup('super_admin'), $=root.$;
 assert.equal($('checkout-review-nav').hidden,true);
 assert.equal($('checkout-review-open').onclick(),undefined);
 assert.equal(root.calls.length,0);
 await $('admin-login').onclick();
 assert.equal($('checkout-review-nav').hidden,false);
 await $('checkout-review-open').onclick();
 assert.equal(root.calls.at(-1).action,'checkout_review_read');
 assert.equal(root.calls.at(-1).session,'test-session');
 assert.equal(root.signs(),1);
 assert.match($('checkout-review-list').textContent,/订单已关闭/);
 assert.match($('checkout-review-list').textContent,/链上最小单位/);
 root.setMode('empty');await $('checkout-review-refresh').onclick();
 assert.equal($('checkout-review-note').textContent,'暂无待复核款项。');
 root.setMode('failure');await $('checkout-review-refresh').onclick();
 assert.match($('checkout-review-note').textContent,/请重试/);
 root.setMode('forbidden');await $('checkout-review-refresh').onclick();
 assert.equal($('checkout-review-nav').hidden,true);
 assert.equal($('checkout-review-list').children.length,0);
 const ordinary=setup('admin');
 await ordinary.$('admin-login').onclick();
 assert.equal(ordinary.$('checkout-review-nav').hidden,true);
 ordinary.$('checkout-review-open').onclick();
 assert.equal(ordinary.calls.length,1);
 const other=setup('super_admin');
 await other.$('admin-login').onclick();
 await other.$('checkout-review-open').onclick();
 assert.equal(other.$('checkout-review-list').children.length,1);
 other.setMode('pending');
 const started=other.awaitRequest();
 const reading=other.$('checkout-review-refresh').onclick();
 await started;
 other.$('exit').onclick();
 other.release();
 await reading;
 assert.equal(other.$('checkout-review-list').children.length,0);
 assert.equal(other.$('checkout-review-nav').hidden,true);
 assert.equal(other.$('admin-workspace').hidden,true);
 console.log('PASS: actual candidate admin script, existing login, no extra signature, role gating, empty/error state, logout and stale response');
})().catch(e=>{console.error(e);process.exitCode=1});
