const assert=require('node:assert/strict');
const fs=require('node:fs');
const {setTimeout:sleep}=require('node:timers/promises');
const {Client}=require('pg');
const socket=process.env.SIDUO_TEST_SOCKET;
if(!socket||!socket.startsWith('/tmp/siduo-pg-race/'))throw Error('Only the private local test socket is supported');
const db=()=>new Client({host:socket,port:55428,user:'checkout_test',database:'postgres',statement_timeout:6000});
const [a,b,observer]=[db(),db(),db()];
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const hex=(n,size=40)=>'0x'+String(n).padStart(size,'0');
const p='siduo_checkout_receipts.';
const v=async(c,q,params)=>(await c.query(q,params)).rows[0].value;
const hold=(c,n,listing)=>v(c,`select ${p}reserve_fixture($1,$2,1,'USDC',56,$3,$4,$5,'100','5',15) value`,[id(n),id(listing),hex(1),hex(2),hex(3)]);
const expire=(c,n)=>v(c,`select ${p}expire_fixture($1) value`,[id(n)]);
const confirm=(c,n,ts)=>v(c,`select ${p}accept_finalized_receipt($1,56,$2,$3,$4,'100',$5,$6,0) value`,[id(n),hex(1),hex(2),hex(3),ts,hex(n,64)]);
const stock=n=>v(observer,`select available value from ${p}inventory_fixture where listing_id=$1`,[id(n)]);
const state=n=>v(observer,`select state value from ${p}order_holds where id=$1`,[id(n)]);
async function releaseAfterObservedWait(lead,follower,query,action='commit'){
 const result=query.then(value=>({value}),error=>({error}));
 try{
  for(let i=0;i<120;i++){
   if(await v(observer,'select $1::int = any(pg_blocking_pids($2::int)) value',[lead.processID,follower.processID])){
    await lead.query(action);
    const x=await result;
    if(x.error)throw x.error;return x.value;
   }
   await sleep(15);
  }
  throw Error('Expected lock contention was not observed');
 }finally{await lead.query('rollback');await result}
}
(async()=>{
 try{
  await Promise.all([a,b,observer].map(c=>c.connect()));
  await observer.query('create role anon; create role authenticated; create role service_role;');
  for(const f of ['atomic-receipt.sql','inventory-holds.sql'])await observer.query(fs.readFileSync(__dirname+'/'+f,'utf8'));
  const version=await v(observer,"select current_setting('server_version') value");
  await a.query('set role service_role');await b.query('set role service_role');
  for(let n=1;n<=24;n++)await observer.query(`insert into ${p}inventory_fixture(listing_id,available) values($1,1)`,[id(n)]);
  for(let i=1;i<=20;i++){
   const lead=i%2?a:b, follow=i%2?b:a;
   await lead.query('begin');
   assert.equal(await hold(lead,100+i,i),'held');
   assert.equal(await releaseAfterObservedWait(lead,follow,hold(follow,200+i,i)),'unavailable');
   assert.equal(await stock(i),0);
   assert.equal(await v(observer,`select count(*)::int value from ${p}order_holds where listing_id=$1`,[id(i)]),1);
  }
  await a.query('begin');assert.equal(await hold(a,301,21),'held');
  assert.equal(await releaseAfterObservedWait(a,b,hold(b,302,21),'rollback'),'held');
  assert.equal(await stock(21),0);assert.equal(await state(302),'held');

  // Fixtures set old order times deliberately; there is no chain or real payment here.
  for(const [n,l,expired] of [[303,22,true],[304,23,true],[305,24,false]]){
   assert.equal(await hold(a,n,l),'held');
   await observer.query(`update ${p}order_holds set opened_at=clock_timestamp()-interval '20 seconds',
    expires_at=clock_timestamp()+($2::int*interval '1 second') where id=$1`,[id(n),expired?-1:15]);
  }
  const proof=()=>v(observer,"select (clock_timestamp()-interval '5 seconds')::text value");
  await a.query('begin');assert.equal(await expire(a,303),true);
  assert.equal(await releaseAfterObservedWait(a,b,expire(b,303)),false);
  assert.equal(await stock(22),1);
  await a.query('begin');assert.equal(await expire(a,304),true);
  assert.equal(await releaseAfterObservedWait(a,b,confirm(b,304,await proof())),'manual_review');
  assert.equal(await stock(23),1);assert.equal(await state(304),'expired');
  const sent=await proof();
  await a.query('begin');assert.equal(await confirm(a,305,sent),'confirmed');
  assert.equal(await releaseAfterObservedWait(a,b,confirm(b,305,sent)),'already_confirmed');
  assert.equal(await state(305),'paid');assert.equal(await stock(24),0);
  assert.equal(await v(observer,`select count(*)::int value from ${p}consumed_receipts`),1);
  console.log(`PASS PostgreSQL ${version}: 20 observed last-item lock races; transaction rollback; concurrent expiry single restock; expiry vs receipt; concurrent same-receipt replay.`);
 }finally{await Promise.allSettled([a,b,observer].map(c=>c.end()))}
})().catch(e=>{console.error(e);process.exitCode=1});
