const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright-core');
const dir=process.argv[2];
const origin='https://mall-checkout-qa.siduo-staging.pages.dev';
const worker=require(dir+'/_worker.js').default;
const files={'/':['index.html','text/html'],'/shop.js':['shop.js','text/javascript'],'/shop.css':['shop.css','text/css']};
const env={ASSETS:{fetch(request){
  const [name,type]=files[new URL(request.url).pathname];
  return new Response(fs.readFileSync(dir+'/'+name),{headers:{'Content-Type':type+'; charset=utf-8'}});
}}};
async function run(){
  for(const url of ['https://siduo-staging.pages.dev','https://other.example','http://mall-checkout-qa.siduo-staging.pages.dev',
    origin+'.example',origin+':8080',origin+'/api',origin+'/_worker.js']){
    assert.equal((await worker.fetch(new Request(url),env)).status,404);
  }
  assert.equal((await worker.fetch(new Request(origin,{method:'POST'}),env)).status,404);
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
  try{
    const page=await browser.newPage({viewport:{width:375,height:812},serviceWorkers:'block'});
    page.setDefaultTimeout(3000);
    await page.clock.install();
    const errors=[],requests=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/*',async route=>{
      const url=route.request().url();
      requests.push(url);
      const response=await worker.fetch(new Request(url),env);
      await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    });
    const response=await page.goto(origin);
    assert.match(response.headers()['content-security-policy'],/connect-src 'none'/);
    assert.equal(await page.locator('#listing-catalog-panel').isVisible(),false);
    const card=page.locator('#listing-catalog article').first();
    for(const currency of ['USDT','USDC','expired']){
      await page.click('#member');
      await card.getByText('布面笔记本').waitFor();
      const asset=currency==='USDC'?currency:'USDT';
      await card.locator('select').selectOption(asset);
      await card.getByText('获取模拟报价').click();
      await card.getByText('模拟订单应付 100 '+asset,{exact:false}).waitFor();
      if(currency==='expired')await page.clock.fastForward(61000);
      await card.getByText('确认模拟支付').click();
      await card.getByText(currency==='expired'?/已过期/:'模拟支付已确认 · 100 '+asset+' · 未转账').waitFor();
      assert.equal(await card.getByText('确认模拟支付').count(),0);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await page.reload();
    assert.equal(await page.locator('#listing-catalog-panel').isVisible(),false);
    assert.deepEqual(errors,[]);
    assert.deepEqual(new Set(requests),new Set(Object.keys(files).map(p=>origin+p)));
    // Even if the worker is missing, the browser entry remains locked on a foreign host.
    await page.unrouteAll();
    await page.route('**/*',async route=>{
      const response=env.ASSETS.fetch(new Request(route.request().url()));
      await route.fulfill({headers:Object.fromEntries(response.headers),body:await response.text()});
    });
    await page.goto('https://wrong.example/');
    assert.ok(await page.isDisabled('#member'));
    console.log('PASS packaged worker, host denial, no external requests, mobile catalog, USDT/USDC, expiry, reset, disabled fallback');
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
