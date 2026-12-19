const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {randomUUID}=require('node:crypto');
const {once}=require('node:events');
const {Pool}=require('pg');
const {chromium}=require('playwright-core');
const {shop,reconcile}=require('./merchant.cjs');
const host=process.argv[2];
assert.match(host,/^\/tmp\/siduo-merchant\.[a-zA-Z0-9]+\/socket$/);
const config={host,port:55428,user:'checkout_test',database:'postgres'};
const owner=new Pool({...config,options:'-c search_path=siduo_checkout_receipts,pg_catalog'});
const service=new Pool({...config,options:'-c role=service_role'});
const hex=(n,len=40)=>'0x'+String(n).padStart(len,'0');
const listing={id:randomUUID(),seller:randomUUID(),price:'100'};
const coin=(n,amountMinor)=>({enabled:true,chainId:56,contract:hex(n),
  fee:{bearer:'seller',version:'v1',amountMinor}});
const policy={recipient:hex(3),assets:{USDT:coin(1,'5'),USDC:coin(2,'7')}};
const server=shop(service,listing,policy,hex(4));
const query=async(sql,args)=>(await owner.query(sql,args)).rows;
let browser;
async function run(){
  await query('create role anon; create role authenticated; create role service_role');
  for(const file of ['atomic-receipt','inventory-holds','late-reconciliation','merchant'])
    await query(readFileSync(__dirname+'/'+file+'.sql','utf8'));
  await query('insert into inventory_fixture(listing_id,available) values($1,4)',[listing.id]);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
  const page=await browser.newPage();
  const post=async(id,currency='USDT')=>(await fetch(url+'/order',{method:'POST',
    body:new URLSearchParams({id,currency,price:'1',fee:'0'})})).json();
  const hold=async id=>(await query('select * from order_holds where id=$1',[id]))[0];
  const ledger=id=>query('select * from allocations where order_id=$1',[id]);
  const proof=async(id,n)=>({
    state:'verified',intent:(await hold(id)).verified_payment_intent,chain:56,
    token:hex(n),payer:hex(4),recipient:hex(3),amount:'100',
    sent:(await query('select clock_timestamp()::text as t'))[0].t,tx:hex(n,64),log:0
  });
  const other=await post(randomUUID());
  for(const [currency,n,fee,net] of [['USDT',1,'5','95'],['USDC',2,'7','93']]){
    await page.goto(url);
    await page.selectOption('select',currency);
    const response=page.waitForResponse(url+'/order');
    await page.getByRole('button',{name:'Place test order'}).click();
    const quote=await (await response).json();
    const {id}=quote;
    assert.deepEqual([quote.state,quote.currency,quote.total],['held',currency,'100']);
    policy.assets[currency].fee={bearer:'seller',version:'v2',amountMinor:'11'};
    assert.deepEqual(await post(id,currency),quote);
    const p=await proof(id,n);
    const send=patch=>reconcile(service,id,{...p,...patch});
    assert.equal(await send({state:'pending'}),'unverified');
    for(const patch of [{chain:97},{token:hex(3-n)},{payer:hex(5)},{recipient:hex(6)},
      {amount:'99'},{amount:'101'},{intent:randomUUID()}])
      assert.equal(await send(patch),'mismatch');
    assert.equal((await hold(id)).state,'held');
    assert.deepEqual(await ledger(id),[]);
    await query('alter table allocations add constraint inject_failure check(false) not valid');
    await assert.rejects(send(),/inject_failure/);
    await query('alter table allocations drop constraint inject_failure');
    assert.equal((await hold(id)).state,'held');
    assert.deepEqual((await Promise.all([send(),send()])).sort(),['already_confirmed','confirmed']);
    assert.equal((await post(id,currency)).state,'paid');
    assert.deepEqual(await ledger(id),[{order_id:id,seller_id:listing.seller,asset:currency,
      chain_id:'56',token:hex(n),fee_version:'v1',buyer_total_raw:'100',
      seller_net_raw:net,platform_fee_raw:fee}]);
    if(n===1)assert.equal(await reconcile(service,other.id,{...p,
      intent:(await hold(other.id)).verified_payment_intent}),'duplicate_receipt');
    console.log(currency,'buyer 100, seller',net,'fee',fee,'PASS');
  }
  const lock=await owner.connect();
  await lock.query('begin');
  await lock.query('select * from inventory_fixture for update');
  const competing=Promise.all([post(randomUUID()),post(randomUUID())]);
  try {
    let waiting=0;
    for(let i=0;i<150 && waiting<2;i++){
      await new Promise(resolve=>setTimeout(resolve,20));
      const [activity]=await query(`select count(*)::int as n from pg_stat_activity
        where query like 'select siduo_checkout_receipts.place_merchant%'
          and wait_event_type='Lock'`);
      waiting=activity.n;
    }
    assert.equal(waiting,2,'both orders must be waiting for inventory');
  } finally {
    await lock.query('rollback');
    lock.release();
  }
  const results=await competing;
  assert.deepEqual(results.map(x=>x.state).sort(),['held','unavailable']);
  const {id}=results.find(x=>x.id);
  await query("update order_holds set opened_at=now()-interval '16 minutes', expires_at=now()-interval '1 minute' where id=$1",[id]);
  const expire=async()=> (await query('select siduo_checkout_receipts.expire_fixture($1) ok',[id]))[0].ok;
  assert.equal(await expire(),true);
  assert.equal(await expire(),false);
  const late={...await proof(id,1),tx:hex(9,64)};
  assert.equal(await reconcile(service,id,late),'manual_review');
  assert.equal(await reconcile(service,id,late),'already_in_review');
  assert.equal((await hold(id)).state,'expired');
  assert.deepEqual(await ledger(id),[]);
  assert.deepEqual(await query('select available from inventory_fixture'),[{available:1}]);
  console.log('PASS browser checkout, snapshots, mismatch, rollback, replay, last unit, expiry and review');
  await require("./mall.test.cjs")(browser,owner,service);
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
  await browser?.close();
  server.close();
  await Promise.all([owner.end(),service.end()]);
});
