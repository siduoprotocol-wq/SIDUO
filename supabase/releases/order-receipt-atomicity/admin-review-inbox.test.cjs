const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const hex=(n,len=40)=>'0x'+String(n).padStart(len,'0');
(async()=>{
 const db=new PGlite();
 try{
  const p='siduo_checkout_receipts.';
  const q=(s,p)=>db.query(s,p);
  await db.exec('create role anon; create role authenticated; create role service_role; create table public.admin_wallets(wallet_address text primary key,role text not null,is_active boolean not null);');
  for(const f of ['atomic-receipt.sql','late-reconciliation.sql','admin-review-inbox.sql'])await db.exec(fs.readFileSync(__dirname+'/'+f,'utf8'));
  const [superAdmin,otherAdmin,disabled,unknown]=[10,11,12,13].map(n=>hex(n));
  for(const [who,role,active] of [[superAdmin,'super_admin',true],[otherAdmin,'admin',true],[disabled,'super_admin',false]])
   await q('insert into public.admin_wallets values($1,$2,$3)',[who,role,active]);
  const now=Date.now(),t=n=>new Date(now+n*1000).toISOString();
  for(const n of [1,2,3,4]){
   await q('insert into '+p+'order_holds(id,verified_payment_intent,state,asset,chain_id,token,payer,recipient,buyer_total_raw,fee_raw,opened_at,expires_at) values($1,$2,$3,\'USDC\',56,$4,$5,$6,100,5,$7,$8)',[id(n),id(n+10),n===4?'held':'expired',hex(1),hex(2),hex(3),t(-100),t(n===4?300:-15)]);
  }
  const classify=n=>q('select '+p+'reconcile_finalized_receipt($1,$2,56,$3,$4,$5,\'100\',$6,$7,0) result',[id(n),id(n+10),hex(1),hex(2),hex(3),t(-10),hex(n,64)]);
  const list=async(actor,n,after=[]) => (await q('select receipt_key,order_id,asset,amount_minor,observed_at::text,recorded_at::text,reason from '+p+'list_payment_review($1,$2,$3,$4,$5,$6)',[actor,n,...(after.length?after:[null,null,null,null])])).rows;
  await db.exec('set role authenticated');
  await assert.rejects(list(superAdmin,2),/permission denied/);
  await db.exec('reset role; set role service_role');
  assert.deepEqual(await list(superAdmin,2),[]);
  for(const n of [1,2,3,4])assert.equal((await classify(n)).rows[0].result,n===4?'confirmed':'manual_review');
  await db.exec('reset role');
  await q('update '+p+'consumed_receipts set confirmed_at=$1',[t(-2)]);
  await db.exec('set role service_role');
  for(const actor of [otherAdmin,disabled,unknown,null])await assert.rejects(list(actor,2),/not authorized/);
  await assert.rejects(list(superAdmin,51),/invalid review page/);
  await assert.rejects(list(superAdmin,2,[t(-2),null,null,null]),/invalid review page/);
  const first=await list(superAdmin,2);
  const last=first.at(-1);
  const next=await list(superAdmin,2,[last.recorded_at,last.receipt_key.chainId,last.receipt_key.txHash,last.receipt_key.logIndex]);
  const rows=[...first,...next];
  assert.deepEqual(rows.map(r=>r.order_id),[id(3),id(2),id(1)]);
  assert.ok(rows.every(r=>r.asset==='USDC'&&r.amount_minor==='100'&&r.reason==='hold_unavailable'&&r.observed_at));
  assert.ok(rows.every(r=>!JSON.stringify(r).includes(hex(2))));
  assert.deepEqual(await list(superAdmin,2),first);
  await db.exec('reset role');
  await q('update public.admin_wallets set is_active=false where wallet_address=$1',[superAdmin]);
  await db.exec('set role service_role');
  await assert.rejects(list(superAdmin,2),/not authorized/);
  console.log('PASS: empty queue, role gating, revoked admin, stable pagination, minimized fields and confirmed-receipt exclusion');
 }finally{await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
