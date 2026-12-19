const {Client}=require('pg');
const {randomUUID:uuid}=require('node:crypto');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {catalogService}=require('../catalog-service.mjs');
const {createAdminSessions}=require('../../../functions/wallet-shop/admin-session.mjs');
const host=process.argv[2];
assert.match(host,/^\/tmp\/siduo-merchant\.[a-zA-Z0-9]+\/socket$/);
const client=(database='siduo_registration_test')=>new Client({host,port:55428,user:'checkout_test',database,statement_timeout:8000});
const root=client('postgres'),owner=client(),a=client(),b=client();
const hex=n=>'0x'+String(n).padStart(40,'0');
const listing=uuid();
const one=async(sql,args)=>(await owner.query(sql,args)).rows[0];
const read=file=>readFileSync(__dirname+'/'+file+'.sql','utf8');
async function run(){
 await root.connect();
 await root.query('create database siduo_registration_test');
 await Promise.all([owner,a,b].map(c=>c.connect()));
 for(const file of ['registration','shop','../../member-listings/member-listings','../../member-listings/listing-so-gate',
  '../../member-listings/listing-photos','../../member-listings/independent-stores','../atomic-receipt','../inventory-holds',
  '../late-reconciliation','../merchant'])await owner.query(read(file));
 const [seller,buyer,other,admin]=[1,2,3,4].map(hex);
 for(const wallet of [seller,buyer,other])await one("insert into public.registrations(wallet_address,chain_id,status) values($1,56,'approved')",[wallet]);
 await one("insert into public.admin_wallets(wallet_address,role) values($1,'admin')",[admin]);
 await Promise.all([a,b].map(c=>c.query('set role service_role')));
 const catalog=async(actor,op,args)=>(await a.query("select public.member_listing_request($1,$2,$3,$4,clock_timestamp()) as data",
   [actor,op,JSON.stringify(args),uuid().replaceAll('-','')])).rows[0].data;
 await catalog(admin,'listing_gate_set',['1',0]);
 const gate=[1,'1000000000000000000'];
 await catalog(seller,'listing_save',[listing,0,'Notebook','Local test',...gate]);
 await assert.rejects(catalog(seller,'listing_review',[listing,1,'approved',...gate]),/ADMIN_REQUIRED/);
 await catalog(admin,'listing_review',[listing,1,'approved',...gate]);
 const before=await catalog(buyer,'listing_member_view',[]);
 assert.equal(before.catalog[0].id,listing);
 await owner.query(read('../catalog-policy'));
 assert.deepEqual(await catalog(buyer,'listing_member_view',[]),before);
 const codec=await createAdminSessions(uuid(),'https://mall.test','https://api.mall.test',Date.now,'member');
 const [s,x,y]=await Promise.all([seller,buyer,other].map(async actor=>(await codec.issue(actor)).token));
 const call=catalogService(a,codec),second=catalogService(b,codec);
 const configure=(expected,delta,usdt='100',usdc='120',token=s,revision=2)=>
   call(token,'configure',{listing,revision,expected,delta,usdt,usdc});
 const offer=(currency='USDT',token=x)=>call(token,'offer',{listing,currency});
 const request=({currency,policy,route})=>({listing,currency,policy,route,request:uuid()});
 const stock=async()=> (await one('select available from siduo_checkout_receipts.inventory_fixture where listing_id=$1',[listing])).available;
 await assert.rejects(call('bad','offer',{listing,currency:'USDT'}),/MEMBER_REQUIRED/);
 await assert.rejects(configure(null,1,'1','1',x),/LISTING_CHANGED/);
 assert.equal(await offer(),null);
 let version=await configure(null,0);
 assert.equal(await offer(),null);
 await owner.query(`insert into siduo_catalog_checkout.assets(asset,chain_id,token,destination,fee_raw,enabled)
  values('USDT',56,$1,$3,'5',true),('USDC',56,$2,$3,'7',false)`,[hex(8),hex(9),hex(7)]);
 assert.equal(await offer(),null);
 version=await configure(version,1,null);
 assert.equal(await offer(),null);
 assert.equal(await offer('USDC'),null);
 version=await configure(version,0);
 await assert.rejects(configure(null,2),/STALE_POLICY/);
 await assert.rejects(configure(version,1,'1','1',y),/LISTING_CHANGED/);
 assert.equal(await offer('USDT',s),null);
 const stale=request(await offer());
 version=await configure(version,0,'105');
 await assert.rejects(call(x,'reserve',stale),/OFFER_UNAVAILABLE/);
 const oldFee=request(await offer());
 await owner.query("update siduo_catalog_checkout.assets set fee_raw='6' where asset='USDT'");
 await assert.rejects(call(x,'reserve',oldFee),/OFFER_UNAVAILABLE/);
 assert.deepEqual(await call(s,'my_policy',{listing}),{version,revision:2,usdt:'105',usdc:'120',available:1});
 assert.equal(await call(y,'my_policy',{listing}),null);
 const rx=request(await offer()),ry=request(await offer('USDT',y));
 for(const k of ['actor','amount','seller','fee','recipient','network','token'])
   await assert.rejects(call(x,'reserve',{...rx,[k]:1}),/INVALID_FIELDS/);
 await assert.rejects(a.query('select * from siduo_checkout_receipts.order_holds'),/permission denied/);
 await assert.rejects(a.query('select * from siduo_catalog_checkout.assets'),/permission denied/);
 await assert.rejects(a.query("select siduo_checkout_receipts.place_merchant(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'USDT',56,'a','b','c','1','0','v')"),/permission denied/);
 await a.query('begin');
 const first=await call(x,'reserve',rx);
 assert.equal(first.total,'105');
 const loser=assert.rejects(second(y,'reserve',ry),/OFFER_UNAVAILABLE/);
 let blocked=false;
 for(let i=0;i<100&&!blocked;i++){
  blocked=(await one('select $1::int=any(pg_blocking_pids($2)) blocked',[a.processID,b.processID])).blocked;
  if(!blocked)await delay(15);
 }
 await a.query('commit');
 await loser;
 assert.ok(blocked);
 assert.equal(await stock(),0);
 assert.deepEqual(await call(x,'reserve',rx),first);
 await assert.rejects(call(x,'reserve',{...rx,currency:'USDC'}),/REQUEST_CONFLICT/);
 assert.equal(await call(y,'my_order',{order:first.id}),null);
 assert.equal(await call(s,'my_order',{order:first.id}),null);
 assert.deepEqual(await call(x,'my_order',{order:first.id}),first);
 console.log('PASS real listing submit/review/catalog, permissions, stale price and fee, final-unit lock, retry and private reads');
 await owner.query("update siduo_catalog_checkout.assets set enabled=true where asset='USDC'");
 version=await configure(version,2,'111');
 const rc=request(await offer('USDC',y));
 const [c,d]=await Promise.all([call(y,'reserve',rc),second(y,'reserve',rc)]);
 assert.deepEqual(c,d);
 assert.equal(await stock(),1);
 const revoked=request(await offer());
 await owner.query("update public.registrations set status='rejected' where wallet_address=$1",[seller]);
 assert.equal(await offer(),null);
 await assert.rejects(call(x,'reserve',revoked),/OFFER_UNAVAILABLE/);
 await owner.query("update public.registrations set status='paid' where wallet_address=$1",[seller]);
 await catalog(seller,'listing_withdraw',[listing,2]);
 assert.equal(await offer(),null);
 await assert.rejects(call(x,'reserve',revoked),/OFFER_UNAVAILABLE/);
 await assert.rejects(configure(version,1,'1','1',s,3),/LISTING_CHANGED/);
 await catalog(seller,'listing_save',[listing,3,'Revised','Local test',...gate]);
 await catalog(admin,'listing_review',[listing,4,'approved',...gate]);
 assert.equal(await offer(),null);
 await configure(version,0,'200','300',s,5);
 assert.equal((await offer()).total,'200');
 await owner.query("update siduo_catalog_checkout.assets set destination=$1,fee_raw='10'",[hex(6)]);
 for(const [order,asset,payer,token,total,net,fee,req] of [[first,'USDT',buyer,hex(8),'105','99','6',rx],[c,'USDC',other,hex(9),'120','113','7',rc]]){
  const h=await one('select *,clock_timestamp()::text sent from siduo_checkout_receipts.order_holds where id=$1',[order.id]);
  assert.deepEqual([h.asset,h.token,h.payer,h.recipient,h.policy_version,h.listing_revision,h.fee_version,h.buyer_total_raw],
    [asset,token,payer,hex(7),req.policy,2,req.route,total]);
  assert.equal(h.seller_id,(await one('select id from public.registrations where wallet_address=$1',[seller])).id);
  const result=await a.query('select siduo_checkout_receipts.reconcile_finalized_receipt($1,$2,56,$3,$4,$5,$6,$7,$8,0) result',
   [order.id,h.verified_payment_intent,token,payer,hex(7),total,h.sent,'0x'+order.id.replaceAll('-','').padStart(64,'0')]);
  assert.equal(result.rows[0].result,'confirmed');
  const entry=await one('select * from siduo_checkout_receipts.allocations where order_id=$1',[order.id]);
  assert.deepEqual([entry.seller_id,entry.asset,entry.seller_net_raw,entry.platform_fee_raw],[h.seller_id,asset,net,fee]);
 }
 assert.equal((await call(x,'reserve',rx)).state,'paid');
 assert.equal(await stock(),1);
 const visible=request(await offer());
 await owner.query('begin');
 try{
  await owner.query(`insert into siduo_shop_private.member_listings(id,owner_id,title,description,status)
   select gen_random_uuid(),owner_id,'Newer','Local test','approved'
   from siduo_shop_private.member_listings cross join generate_series(1,50) where id=$1`,[listing]);
  const hidden=(await owner.query("select public.member_listing_request($1,'listing_member_view','[]',$2,clock_timestamp()) data",
   [buyer,uuid().replaceAll('-','')])).rows[0].data.catalog;
  assert.equal(hidden.length,50);
  assert.ok(!hidden.some(row=>row.id===listing));
  const local=catalogService(owner,codec);
  assert.equal(await local(x,'offer',{listing,currency:'USDT'}),null);
  await assert.rejects(local(x,'reserve',visible),/OFFER_UNAVAILABLE/);
 }finally{await owner.query('rollback');}
 const last=await call(x,'reserve',visible);
 await owner.query(`update siduo_checkout_receipts.order_holds set opened_at=now()-interval '16 minutes',
  expires_at=now()-interval '1 minute' where id=$1`,[last.id]);
 assert.equal((await call(x,'reserve',visible)).state,'expired');
 for(const expected of [true,false]){
  const {rows:[{ok}]}=await a.query('select siduo_checkout_receipts.expire_fixture($1) ok',[last.id]);
  assert.equal(ok,expected);
 }
 assert.equal(await stock(),1);
 console.log('PASS seller-only policy read, catalog limit, expired retry and single restock');
 await a.query('reset role; set role authenticated');
 await assert.rejects(a.query('select siduo_catalog_checkout.offer(null,null,null)'),/permission denied/);
 console.log('PASS concurrent idempotency, seller suspension, withdrawn/reapproved listing, USDT/USDC frozen terms and simulated allocations');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>Promise.allSettled([a,b,owner,root].map(c=>c.end())));
