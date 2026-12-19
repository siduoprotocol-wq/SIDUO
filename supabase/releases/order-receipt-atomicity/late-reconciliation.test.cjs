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
  const v=async(s,p)=>(await q(s,p)).rows[0].value;
  await db.exec('create role anon; create role authenticated; create role service_role;');
  for(const f of ['atomic-receipt.sql','late-reconciliation.sql'])await db.exec(fs.readFileSync(__dirname+'/'+f,'utf8'));
  const now=Date.now(), t=n=>new Date(now+n*1000).toISOString();
  for(const n of [1,2,3,4]){
   await q('insert into '+p+'order_holds(id,verified_payment_intent,state,asset,chain_id,token,payer,recipient,buyer_total_raw,fee_raw,opened_at,expires_at) values($1,$2,$3,\'USDC\',56,$4,$5,$6,100,5,$7,$8)',[id(n),id(n+10),n===1?'expired':'held',hex(1),hex(2),hex(3),t(-100),t(n===3?-20:300)]);
  }
  const run=(n,h,intent=id(n+10),at=t(-10),total='100')=>v('select '+p+'reconcile_finalized_receipt($1,$2,56,$3,$4,$5,$6,$7,$8,0) value',[id(n),intent,hex(1),hex(2),hex(3),total,at,hex(h,64)]);
  await db.exec('set role authenticated');
  await assert.rejects(run(1,1),/permission denied/);
  await db.exec('reset role; set role service_role');
  await assert.rejects(q('select '+p+'accept_finalized_receipt($1,56,$2,$3,$4,\'100\',$5,$6,0)',[id(1),hex(1),hex(2),hex(3),t(-10),hex(97,64)]),/permission denied/);
  assert.equal(await run(1,1,id(12)),'mismatch');
  assert.equal(await run(4,99,id(14),t(-10),'99'),'mismatch');
  assert.equal(await run(1,1),'manual_review');
  assert.equal(await run(1,1),'already_in_review');
  assert.equal(await run(2,1),'duplicate_receipt');
  assert.equal(await run(2,2),'confirmed');
  assert.equal(await run(2,2),'already_confirmed');
  assert.equal(await run(2,5),'manual_review');
  assert.equal(await run(3,3,id(13),t(-10)),'manual_review');
  assert.equal(await run(3,6,id(13),t(-30)),'manual_review');
  await db.exec('begin');
  assert.equal(await run(4,8),'confirmed');
  await db.exec('rollback');
  await db.exec('reset role');
  assert.deepEqual((await q('select state from '+p+'order_holds order by id')).rows.map(r=>r.state),['expired','paid','held','held']);
  const rows=(await q('select disposition, review_reason, observed_chain_at is not null as timed from '+p+'consumed_receipts order by tx_hash')).rows;
  assert.deepEqual(rows.map(r=>r.review_reason),['hold_unavailable',null,'received_after_deadline','additional_payment','confirmation_after_deadline']);
  assert.ok(rows.every(r=>r.timed));
  assert.equal(rows.filter(r=>r.disposition==='confirmed').length,1);
  console.log('PASS: late and additional payment records, replay, shared receipt identity, trusted order binding, rollback and access');
 }finally{await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
