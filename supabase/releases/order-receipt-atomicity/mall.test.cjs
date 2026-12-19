const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {createShopHandler}=require('../../functions/wallet-shop/handler.mjs');
const {createAdminSessions}=require('../../functions/wallet-shop/admin-session.mjs');
const {createSimulation}=require('./mall-simulation.cjs');
const origin='https://mall.test',endpoint='https://api.mall.test';
const api=endpoint+'/functions/v1/wallet-shop';
const hex=n=>'0x'+String(n).padStart(40,'0');
const buyer=hex(4);
const coin=(n,amountMinor)=>({enabled:true,chainId:56,contract:hex(n),
  fee:{bearer:'seller',version:'mall1',amountMinor}});
module.exports=async function testMall(browser,owner,service){
  const listing={id:randomUUID(),seller:randomUUID(),price:'100',version:1,updated_at:new Date().toISOString()};
  const item={id:listing.id,title:'会员测试商品',description:'测试样品',updated_at:listing.updated_at};
  const policy={recipient:hex(3),assets:{USDT:coin(1,'5'),USDC:coin(2,'7')}};
  await owner.query('insert into inventory_fixture(listing_id,available) values($1,5)',[listing.id]);
  const simulation=createSimulation(service,owner,listing,policy);
  const memberSessions=await createAdminSessions(randomUUID(),origin,endpoint,Date.now,'member');
  let approved=true;
  const options={origin,endpoint,memberSessions,recover:async()=>buyer,
    dispatch:async({p_actor,p_op})=>{
      if(!approved||![buyer,hex(5)].includes(p_actor)||p_op!=='member_dashboard')
        return {error:{message:'MEMBER_REQUIRED'}};
      return {data:{items:[{sku:'test',title:'平台测试商品',in_stock:true}],orders:[],
        listings:{mine:[],catalog:[{...item}]}}};
    }};
  const disabled=createShopHandler(options);
  const enabled=createShopHandler({...options,simulation});
  const call=(handler,token,body)=>handler(new Request(api,{method:'POST',headers:{
    Origin:origin,'Content-Type':'application/json',...(token?{'x-siduo-shop-session':token}:{})
  },body:JSON.stringify(body)}));
  const token=(await memberSessions.issue(buyer)).token;
  const payload={operation:'sim_quote',args:[listing.id,'USDT',1,randomUUID()]};
  assert.equal((await call(disabled,token,payload)).status,400);
  assert.equal((await call(enabled,null,payload)).status,400);
  assert.equal((await call(enabled,'invalid',payload)).status,401);
  approved=false;
  assert.equal((await call(enabled,token,payload)).status,403);
  approved=true;
  for(const field of ['amount','fee','recipient','chain','token','payer'])
    assert.equal((await call(enabled,token,{...payload,[field]:1})).status,400);
  assert.equal((await call(enabled,token,{...payload,args:[...payload.args,1]})).status,400);
  const files=new Map(['/portal/shop/index.html','/portal/shop/shop.js','/portal/shop/shop.css','/wallet-picker.js']
    .map(path=>[path,readFileSync(__dirname+'/../../..'+path,'utf8')]));
  // Test-only host substitution. All browser traffic terminates inside Playwright.
  const liveEndpoint=JSON.parse(files.get('/portal/shop/shop.js').match(/Object.freeze\((\{.*?\})\)/)[1]).endpoint;
  for(const [path,source] of files)files.set(path,source.replaceAll(liveEndpoint,endpoint)
    .replaceAll('https://siduoprotocol.com',origin).replace(/sb_publishable_[a-zA-Z0-9_-]{20,}/g,'sb_publishable_'+'x'.repeat(32)));
  for(const handler of [disabled,enabled]){
    const page=await browser.newPage({serviceWorkers:'block'});
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(address=>{
      window.calls=[];
      window.ethereum={on(){},removeListener(){},async request({method}){
        window.calls.push(method);
        if(method==='eth_chainId')return '0x38';
        if(method==='eth_accounts'||method==='eth_requestAccounts')return [address];
        if(method==='personal_sign')return '0x'+'1'.repeat(130);
        throw Error('Unexpected wallet action');
      }};
    },buyer);
    let last;
    await page.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if(req.url()===api){
        if(req.method()==='POST')last=req.postDataJSON();
        const response=await handler(new Request(api,{method:req.method(),headers:await req.allHeaders(),
          body:req.postData()||undefined}));
        return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),
          body:await response.text()});
      }
      if(url.origin!==origin||!files.has(url.pathname))return route.abort();
      const type=url.pathname.endsWith('.js')?'application/javascript':url.pathname.endsWith('.css')?'text/css':'text/html';
      return route.fulfill({contentType:type+'; charset=utf-8',body:files.get(url.pathname)});
    });
    await page.goto(origin+'/portal/shop/index.html');
    await page.selectOption('#walletPicker','1');
    await page.click('#member');
    const card=page.locator('#listing-catalog article');
    try{await card.waitFor();}catch(e){console.error(await page.innerText('#status'),errors);throw e;}
    assert.match(await card.innerText(),/会员测试商品/);
    assert.equal(await page.getByText('提交 1 件测试订单').count(),1);
    const start=card.getByText('获取模拟报价');
    if(handler===disabled){
      assert.equal(await start.count(),0);
      assert.equal(await card.getByText(/模拟支付/).count(),0);
      await page.close();
      continue;
    }
    for(const currency of ['USDT','USDC','duplicate','expired','changed']){
      if(currency!=='USDT'){
        await page.click('#logout');
        await page.click('#member');
        await start.waitFor();
      }
      const asset=currency==='USDC'?currency:'USDT';
      await card.locator('select').selectOption(asset);
      await start.click();
      await card.getByText('模拟订单应付 100 '+asset,{exact:false}).waitFor();
      const id=last.args.at(-1);
      const confirm={operation:'sim_confirm',args:[listing.id,id]};
      const other=(await memberSessions.issue(hex(5))).token;
      assert.equal((await call(enabled,other,confirm)).status,409);
      if(currency==='duplicate')assert.equal((await call(enabled,token,confirm)).status,200);
      if(currency==='expired')await owner.query(`update order_holds set opened_at=now()-interval '16 min',
        expires_at=now()-interval '1 min' where id=$1`,[id]);
      if(currency==='changed')item.updated_at='changed';
      await card.getByText('确认模拟支付').click();
      if(currency==='duplicate'){
        await card.getByText(/重复/).waitFor();
        assert.equal((await owner.query('select * from allocations where order_id=$1',[id])).rowCount,1);
      }else if(currency==='expired'||currency==='changed'){
        await card.getByText(currency==='expired'?/已过期/:/状态已变化/).waitFor();
        assert.equal((await owner.query('select * from allocations where order_id=$1',[id])).rowCount,0);
      }else{
        await card.getByText('模拟支付已确认 · 100 '+asset+' · 未转账').waitFor();
        assert.equal((await call(enabled,token,confirm)).status,409);
        const {rows}=await owner.query('select asset,buyer_total_raw,seller_net_raw,platform_fee_raw from allocations where order_id=$1',[id]);
        assert.deepEqual(rows,[{asset,buyer_total_raw:'100',seller_net_raw:asset==='USDT'?'95':'93',platform_fee_raw:asset==='USDT'?'5':'7'}]);
      }
      assert.equal(await card.getByText('确认模拟支付').count(),0);
    }
    assert.deepEqual(errors,[]);
    assert.ok((await page.evaluate(()=>window.calls)).every(method=>
      ['eth_chainId','eth_accounts','eth_requestAccounts','personal_sign'].includes(method)));
    await page.close();
  }
  console.log('PASS mall catalog, disabled profile, member sessions, tampering, USDT/USDC, replay, expiry, listing change');
};
