const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {setTimeout}=require('node:timers/promises');
const {PGlite}=require('@electric-sql/pglite');
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const hex=(n,len=40)=>'0x'+String(n).padStart(len,'0');

(async()=>{
 const db=new PGlite();
 try{
  await db.exec('create role anon; create role authenticated; create role service_role;');
  for(const f of ['atomic-receipt.sql','inventory-holds.sql']) await db.exec(readFileSync(__dirname+'/'+f,'utf8'));
  const q=(s,p)=>db.query(s,p);
  const value=async(s,p)=>(await q(s,p)).rows[0].value;
  const available=n=>value('select available value from siduo_checkout_receipts.inventory_fixture where listing_id=$1',[id(n)]);
  const hold=(o,l,sec=15,fee='5',asset='USDT')=>value('select siduo_checkout_receipts.reserve_fixture($1,$2,1,$3,56,$4,$5,$6,$7,$8,$9) value',[id(o),id(l),asset,hex(asset==='USDC'?9:1),hex(2),hex(3),'100',fee,sec]);
  const expire=o=>value('select siduo_checkout_receipts.expire_fixture($1) value',[id(o)]);
  const confirm=(o,at,asset='USDT')=>value('select siduo_checkout_receipts.accept_finalized_receipt($1,56,$2,$3,$4,\'100\',$5,$6,0) value',[id(o),hex(asset==='USDC'?9:1),hex(2),hex(3),at,hex(o,64)]);
  for (const [n,stock,enabled] of [[1,1,true],[2,1,true],[3,0,true],[4,1,false],[5,3,true]])
   await q('insert into siduo_checkout_receipts.inventory_fixture values($1,$2,$3)',[id(n),stock,enabled]);
  await db.exec('set role authenticated');
  await assert.rejects(hold(1,1),/permission denied/);
  await assert.rejects(expire(1),/permission denied/);
  await db.exec('reset role; set role service_role');
  assert.equal(await hold(1,1,1),'held');
  assert.equal(await hold(2,1),'unavailable');
  assert.equal(await hold(3,3),'unavailable');
  assert.equal(await hold(4,4),'unavailable');
  assert.equal(await expire(1),false);
  assert.equal(await hold(5,2,15,'5','USDC'),'held');
  await assert.rejects(hold(6,5,15,'100'),/check constraint/);
  assert.equal(await hold(7,5),'held');
  await assert.rejects(hold(7,5),/duplicate key/);
  await db.exec('reset role');
  assert.equal(await available(1),0);
  assert.equal(await available(2),0);
  assert.equal(await available(5),2);
  const proofTimes={};
  for(const n of [1,5]){
   proofTimes[n]=await value("select (opened_at+interval '20 milliseconds')::text value from siduo_checkout_receipts.order_holds where id=$1",[id(n)]);
  }
  await setTimeout(35);
  await db.exec('set role service_role');
  assert.equal(await confirm(5,proofTimes[5],'USDC'),'confirmed');
  assert.equal(await expire(5),false);
  await setTimeout(1100);
  assert.equal(await expire(1),true);
  assert.equal(await expire(1),false);
  assert.equal(await confirm(1,proofTimes[1]),'manual_review');
  assert.equal(await hold(8,1),'held');
  assert.equal(await hold(9,1),'unavailable');
  await db.exec('reset role');
  assert.equal(await available(1),0);
  assert.equal(await available(2),0);
  assert.equal(await value('select seller_net_raw::text value from siduo_checkout_receipts.order_holds where id=$1',[id(5)]),'95');
  assert.equal(await value('select count(*)::int value from siduo_checkout_receipts.consumed_receipts'),1);
  console.log('PASS: last item; no oversell in sequential calls; no double restock; paid hold keeps stock; expired payment goes to review; invalid and duplicate orders roll back stock; disabled listing; seller fee; role checks');
 }finally{await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
