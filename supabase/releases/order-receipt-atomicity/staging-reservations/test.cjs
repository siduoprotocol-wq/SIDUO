const {Client}=require('pg');
const {randomUUID:uuid}=require('node:crypto');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {catalogService}=require('../catalog-service.mjs');
const host=process.argv[2];
assert.match(host,/^\/tmp\/siduo-merchant\.[a-zA-Z0-9]+\/socket$/);
const client=(database='siduo_registration_test')=>new Client({host,port:55428,user:'checkout_test',database,statement_timeout:8000});
const root=client('postgres'),owner=client(),a=client(),b=client(),w=client();
const clients=[owner,a,b,w];
const read=file=>readFileSync(__dirname+'/'+file+'.sql','utf8');
const one=async(sql,args)=>(await owner.query(sql,args)).rows[0];
const install=read('install');
assert.ok(install.includes(read('preflight')));
assert.ok(install.includes(read('verify')));
const schema='siduo_catalog_checkout';
const listing=uuid();
const sessions=new Map(['seller','buyer','other'].map((name,n)=>[name,{actor:'0x'+String(n+1).padStart(40,'0')}]));
const codec={verify:key=>sessions.get(key)};
const call=catalogService(a,codec),second=catalogService(b,codec);
const stock=async()=> (await one('select available::int from siduo_catalog_checkout.inventory where listing_id=$1',[listing])).available;
const configure=(expected,delta,token='seller')=>call(token,'configure',{listing,revision:1,expected,delta,usdt:'100',usdc:'120'});
const offer=(actor='buyer',currency='USDT')=>call(actor,'offer',{listing,currency});
const reserve=({currency,policy,route})=>({listing,currency,policy,route,request:uuid()});
const baseline=async()=> (await owner.query(`select to_jsonb(l) as listing,to_jsonb(p) as platform_stock
 from siduo_shop_private.member_listings l cross join siduo_shop_private.products p`)).rows;
async function run(){
 await root.connect();
 assert.match((await root.query('show server_version')).rows[0].server_version,/^17\./);
 await root.query('create database siduo_registration_test');
 await Promise.all(clients.map(c=>c.connect()));
 for(const file of ['../catalog-test/registration','../catalog-test/shop','../../member-listings/member-listings',
  '../../member-listings/listing-so-gate','../../member-listings/listing-photos'])await owner.query(read(file));
 for(const {actor} of sessions.values())
  await one("insert into public.registrations(wallet_address,chain_id,status) values($1,56,'approved')",[actor]);
 await owner.query(`create table siduo_shop_private.products(sku text primary key,available bigint not null);
 insert into siduo_shop_private.products values('existing',37)`);
 await one(`insert into siduo_shop_private.member_listings(id,owner_id,title,description,status)
 select $1,id,'Approved','Existing item','approved' from public.registrations where wallet_address=$2`,
 [listing,sessions.get('seller').actor]);
 // Model a separate non-superuser owner with access to prerequisite rows.
 await owner.query(`
  create role test_migrator nologin;
  grant create on database siduo_registration_test to test_migrator;
  grant usage on schema siduo_shop_private to test_migrator;
  grant select,update,references on public.registrations,siduo_shop_private.member_listings to test_migrator;
  grant select on siduo_shop_private.products to test_migrator;
  grant execute on function siduo_shop_private.member_id(text,boolean) to test_migrator;
  grant test_migrator to checkout_test;
  set role test_migrator`);
 await assert.rejects(owner.query(read('preflight')),/migration owner access/);
 await owner.query(`reset role;
  alter table public.registrations owner to test_migrator;
  alter table siduo_shop_private.member_listings owner to test_migrator;
  set role test_migrator`);
 const before=await baseline();
 await owner.query('begin read only');
 await owner.query(read('preflight'));
 await owner.query('commit');
 await owner.query(install);
 await owner.query(read('verify'));
 assert.deepEqual(await baseline(),before);
 await assert.rejects(owner.query(install),/already exist/);
 await owner.query('rollback');
 await owner.query(read('rollback-empty'));
 assert.equal((await one("select to_regnamespace('siduo_catalog_checkout') as name")).name,null);
 assert.deepEqual(await baseline(),before);
 await owner.query(install);
 await owner.query(read('verify'));
 assert.deepEqual(await baseline(),before);
 for(const role of ['service_role','authenticated','anon']){
  await a.query('set role '+role);
  await assert.rejects(offer(),/permission denied/);
  await a.query('reset role');
 }
 assert.equal((await one("select count(*)::int n from siduo_catalog_checkout.assets")).n,0);
 console.log('PASS PostgreSQL 17 preflight, fresh install, duplicate refusal, empty rollback and reinstall, existing catalog/stock, no API grants');
 // Test-only isolated principals. The release SQL grants nothing.
 await owner.query(`
 reset role;
 create role test_reserver nologin;
 create role test_expirer nologin;
 set role test_migrator;
 grant usage on schema siduo_catalog_checkout to test_reserver,test_expirer;
 grant execute on function siduo_catalog_checkout.configure(text,uuid,int,uuid,text,text,int),
 siduo_catalog_checkout.my_policy(text,uuid),siduo_catalog_checkout.offer(text,uuid,text),
 siduo_catalog_checkout.reserve(text,uuid,text,uuid,uuid,uuid),siduo_catalog_checkout.my_order(text,uuid) to test_reserver;
 grant execute on function siduo_catalog_checkout.expire_due(int) to test_expirer`);
 await Promise.all([a,b].map(c=>c.query('set role test_reserver')));
 await w.query('set role test_expirer');
 const expire=async c=>(await c.query('select siduo_catalog_checkout.expire_due(100) as n')).rows[0].n;
 await assert.rejects(expire(a),/permission denied/);
 await assert.rejects(catalogService(w,codec)('buyer','offer',{listing,currency:'USDT'}),/permission denied/);
 await assert.rejects(a.query("update siduo_catalog_checkout.order_holds set state='paid'"),/permission denied/);
 await assert.rejects(a.query('update siduo_catalog_checkout.control set enabled=true'),/permission denied/);
 assert.deepEqual((await owner.query('select proname from pg_proc where pronamespace=$1::regnamespace order by proname',[schema])).rows.map(r=>r.proname),
  ['configure','expire_due','my_order','my_policy','offer','reserve','rotate_asset']);
 await assert.rejects(configure(null,1),/CHECKOUT_CLOSED/);
 assert.equal(await offer(),null);
 await assert.rejects(call('buyer','reserve',{listing,currency:'USDT',policy:uuid(),route:uuid(),request:uuid()}),/CHECKOUT_CLOSED/);
 // Local denominations and fixed fees only. There is no payment endpoint or token configuration.
 await owner.query('update siduo_catalog_checkout.control set enabled=true');
 await assert.rejects(configure(null,1,'other'),/LISTING_CHANGED/);
 const version=await configure(null,1);
 assert.equal(await offer(),null);
 await owner.query("insert into siduo_catalog_checkout.assets(asset,fee_raw) values('USDT','5'),('USDC','7')");
 assert.equal(await offer(),null);
 await owner.query('update siduo_catalog_checkout.assets set enabled=true');
 const stale=reserve(await offer());
 await owner.query("update siduo_catalog_checkout.assets set fee_raw='6' where asset='USDT'");
 await assert.rejects(call('buyer','reserve',stale),/OFFER_UNAVAILABLE/);
 console.log('PASS separate authorities, closed controls, missing/disabled assets and stale fee');
 const rx=reserve(await offer()),ry=reserve(await offer('other','USDC'));
 await a.query('begin');
 const first=await call('buyer','reserve',rx);
 const loser=assert.rejects(second('other','reserve',ry),/OFFER_UNAVAILABLE/);
 let blocked=false;
 for(let i=0;i<100&&!blocked;i++){
  blocked=(await one('select $1::int=any(pg_blocking_pids($2)) blocked',[a.processID,b.processID])).blocked;
  if(!blocked)await delay(15);
 }
 await a.query('commit');
 await loser;
 assert.ok(blocked);
 assert.equal(await stock(),0);
 assert.deepEqual(await call('buyer','reserve',rx),first);
 await assert.rejects(call('buyer','reserve',{...rx,currency:'USDC'}),/REQUEST_CONFLICT/);
 assert.equal(await call('other','my_order',{order:first.id}),null);
 await configure(version,1);
 const rc=reserve(await offer('other','USDC'));
 const [c,d]=await Promise.all([call('other','reserve',rc),second('other','reserve',rc)]);
 assert.deepEqual(c,d);
 assert.equal(await stock(),0);
 assert.deepEqual((await owner.query('select asset,buyer_total_raw,fee_raw,seller_net_raw from siduo_catalog_checkout.order_holds order by asset')).rows,
  [{asset:'USDC',buyer_total_raw:'120',fee_raw:'7',seller_net_raw:'113'},{asset:'USDT',buyer_total_raw:'100',fee_raw:'6',seller_net_raw:'94'}]);
 assert.equal(await expire(w),0);
 await owner.query('update siduo_catalog_checkout.control set enabled=false');
 await owner.query("update siduo_catalog_checkout.order_holds set opened_at=now()-interval '16 minutes',expires_at=now()-interval '1 minute'");
 await b.query('reset role; set role test_expirer');
 await w.query('begin');
 assert.equal(await expire(w),2);
 assert.equal(await expire(b),0);
 await w.query('commit');
 assert.equal(await expire(b),0);
 assert.equal(await stock(),2);
 assert.equal((await call('buyer','reserve',rx)).state,'expired');
 assert.equal(await offer(),null);
 await assert.rejects(call('buyer','reserve',{...rx,request:uuid()}),/CHECKOUT_CLOSED/);
 await assert.rejects(owner.query(read('rollback-empty')),/Rollback refused/);
 await owner.query('rollback');
 assert.equal(await stock(),2);
 assert.deepEqual(await baseline(),before);
 console.log('PASS observed last-unit lock, concurrent replay, privacy, fee snapshots, closure, expiry contention, single restock and nonempty rollback refusal');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>Promise.allSettled([root,...clients].map(c=>c.end())));
