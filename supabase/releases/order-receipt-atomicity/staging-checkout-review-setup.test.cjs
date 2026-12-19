const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const hx=n=>'0x'+String(n).padStart(64,'0');
const a=n=>'0x'+String(n).padStart(40,'0');
(async()=>{
 const db=new PGlite();
 try{
  const q=(s,p)=>db.query(s,p);
  const rpc=(actor,limit=20,cursor=[null,null,null,null])=>q("select * from public.siduo_stage_checkout_review_list($1,$2,$3,$4,$5,$6)",[actor,limit,...cursor]);
  await db.exec("create role anon;create role authenticated;create role service_role;create table public.admin_wallets(wallet_address text,role text,is_active boolean);");
  for(const [i,role,active] of [[1,'super_admin',true],[2,'admin',true],[3,'super_admin',false]])
    await q('insert into public.admin_wallets values($1,$2,$3)',[a(i),role,active]);
  const sql=fs.readFileSync(__dirname+'/staging-checkout-review-setup.sql','utf8');
  await db.exec(sql);
  await db.exec('set role authenticated');
  await assert.rejects(rpc(a(1)),/permission denied/);
  await db.exec('reset role; set role service_role');
  assert.deepEqual((await rpc(a(1))).rows,[]);
  await assert.rejects(rpc(a(2)),/not authorized/);
  await assert.rejects(rpc(a(3)),/not authorized/);
  await assert.rejects(q('select * from siduo_checkout_review_stage.consumed_receipts'),/permission denied/);
  await assert.rejects(q('insert into siduo_checkout_review_stage.order_holds values ($1,\'USDC\',100)',[id(99)]),/permission denied/);
  await db.exec('reset role');
  for(const n of [1,2,3]){
   await q('insert into siduo_checkout_review_stage.order_holds values ($1,\'USDC\',100)',[id(n)]);
   await q("insert into siduo_checkout_review_stage.consumed_receipts values ($1,56,$2,0,$3,$4,'2026-12-19T02:00:00Z','2026-12-19T02:10:00Z')",[id(n),hx(n),n===3?'confirmed':'manual_review',n===3?null:'hold_unavailable']);
  }
  await db.exec('set role service_role');
  const [first]=(await rpc(a(1),1)).rows;
  assert.equal(first.order_id,id(2));assert.equal(first.amount_minor,'100');
  const [next]=(await rpc(a(1),1,['2026-12-19T02:10:00Z','56',hx(2),'0'])).rows;
  assert.equal(next.order_id,id(1));assert.equal(next.reason,'hold_unavailable');
  assert.deepEqual((await rpc(a(1),1,['2026-12-19T02:10:00Z','56',hx(1),'0'])).rows,[]);
  await db.exec('reset role');
  assert.equal((await q('select count(*)::int n from public.admin_wallets')).rows[0].n,3);
  assert.equal((await q("select to_regnamespace('siduo_checkout_receipts') actual_checkout")).rows[0].actual_checkout,null);
  console.log('PASS: schema installs empty, no live checkout schema, super-admin-only reads, no service writes, staged fixtures paginate, existing admin roles untouched');
 }finally{await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
