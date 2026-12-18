const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
(async()=>{
 const db=new PGlite();try{
  const q=(s,p=[])=>db.query(s,p);
  await db.exec("create role anon;create role authenticated;create role service_role;create schema siduo_member_internal;create table public.admin_wallets(wallet_address text,role text,is_active boolean)");
  await db.exec(readFileSync(__dirname+'/reference-price-store.sql','utf8'));
  const admin='0x'+'1'.repeat(40),op='0x'+'2'.repeat(40);
  await q("insert into admin_wallets values($1,'super_admin',true),($2,'admin',true)",[admin,op]);
  const get=async()=>(await q("select public.siduo_so_reference_price_read() v")).rows[0].v;
  const set=async(a,v,p)=>(await q("select public.siduo_so_reference_price_set($1,$2,$3) v",[a,v,p])).rows[0].v;
  await db.exec('set role authenticated');await assert.rejects(get(),/permission denied/);await assert.rejects(set(admin,'0','1'),/permission denied/);await db.exec('reset role');
  await db.exec('set role service_role');
  assert.equal(await get(),null);
  assert.deepEqual(await set(op,'0','1'),{status:'forbidden'});
  await assert.rejects(set(admin,'0','1e6'),/REFERENCE_PRICE_INPUT/);
  await assert.rejects(set(admin,'0','0.000'),/REFERENCE_PRICE_INPUT/);
  const first=await set(admin,'0','0.000000000123');assert.equal(first.record.price,'0.000000000123');
  assert.equal(first.record.version,'1');assert(Number.isFinite(Date.parse(first.record.updatedAt)));
  assert.deepEqual(await set(admin,'0','1'),{status:'conflict'});
  const second=await set(admin,'1','2.1200');assert.equal(second.record.price,'2.12');assert.equal(second.record.version,'2');
  await db.exec('reset role');
  const audit=(await q("select version,previous_price::text p from siduo_member_internal.so_reference_price_audit order by version")).rows;
  assert.deepEqual(audit.map(x=>x.p),[null,'0.000000000123']);
  await q("update admin_wallets set is_active=false where wallet_address=$1",[admin]);
  await db.exec('set role service_role');
  assert.deepEqual(await set(admin,'2','1'),{status:'forbidden'});
  assert.equal((await get()).price,'2.12');
  console.log('PASS: no fabricated quote, client and ordinary-admin denial, exact decimals, version conflict, audit history, revoked administrator denied');
 }finally{await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
