const assert=require("node:assert/strict"), fs=require("node:fs");
const {chromium}=require(process.env.PLAYWRIGHT_CORE||"playwright-core");
const [bin,fixture]=process.argv.slice(2);
(async()=>{
 const browser=await chromium.launch({executablePath:bin,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--disable-software-rasterizer"]});
 try {
  for(const width of [390,1280]){
   const p=await browser.newPage({viewport:{width,height:850}});
   const err=[];p.on("pageerror",e=>err.push(e.message));
   let requests=0;await p.route("**/*",r=>{requests++;return r.abort();});
   await p.setContent(fs.readFileSync(fixture,"utf8"),{waitUntil:"domcontentloaded"});
   const nav=p.getByRole("button",{name:"SO 模拟凭证",exact:true});
   assert.equal(await nav.isVisible(),true,err.join("; "));
   assert.equal(await p.locator("#shop-receipt-pane").isVisible(),false);
   assert.equal(await p.locator("#stub-receipt-field").count(),0,"lazy mount");
   assert.equal(await p.locator("#market-browse-tools").isVisible(),true);
   await nav.click();
   assert.equal(await nav.getAttribute("aria-pressed"),"true");
   assert.equal(await p.locator("#shop-receipt-pane").isVisible(),true);
   assert.match(await p.locator("#receipt-disclaimer").innerText(),/不是支付/);
   for(const id of ["market-browse-tools","market-items","listing-catalog-panel","market-orders","listing-panel","store-settings"]){
    assert.equal(await p.locator("#"+id).isVisible(),false,id);
   }
   await p.locator("#stub-receipt-field").fill("unsent fixture");
   await p.getByRole("button",{name:"我的订单",exact:true}).click();
   assert.equal(await p.locator("#market-orders").isVisible(),true);
   assert.equal(await p.locator("#shop-receipt-pane").isVisible(),false);
   await nav.click();
   assert.equal(await p.locator("#stub-receipt-field").inputValue(),"unsent fixture","same-session draft retained");
   await p.getByRole("button",{name:"退出商城",exact:true}).click();
   assert.equal(await nav.isVisible(),false);
   assert.equal(await p.locator("#stub-receipt-field").count(),0,"session tears down private panel");
   assert.equal(requests,0,"navigation starts no payment or network call");
   assert.deepEqual(err,[]);
   console.log(`PASS member receipt separation, retained draft, logout cleanup at ${width}px`);
   await p.close();
  }
  const admin=await browser.newPage({viewport:{width:1100,height:800}});
  await admin.setContent(fs.readFileSync(fixture+".admin","utf8"),{waitUntil:"domcontentloaded"});
  assert.equal(await admin.locator("#so-receipts").isVisible(),false);
  assert.equal(await admin.locator("#receipt-disclaimer").isVisible(),false);
  assert.equal(await admin.locator("#incoming-so-preview").isVisible(),true);
  assert.equal(await admin.locator("#market-orders").isVisible(),true);
  console.log("PASS existing admin mock receipt ledger and order layout preserved");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
