const {chromium}=require(process.env.PLAYWRIGHT_CORE||"playwright-core");
const {readFileSync}=require("node:fs");
(async()=>{
 const [binary,file,width]=process.argv.slice(2);
 const browser=await chromium.launch({executablePath:binary,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--disable-software-rasterizer"]});
 try {
  const page=await browser.newPage({viewport:{width:Number(width),height:850}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",route=>route.abort());
  await page.setContent(readFileSync(file,"utf8"),{waitUntil:"domcontentloaded"});
  const ok=await page.locator("html").getAttribute("data-test");
  if(ok!=="passed")throw Error(errors.join("; ")||"No test result");
  const overflow=await page.locator(".work-overview").evaluate(el=>el.scrollWidth>el.clientWidth+1);
  if(overflow)throw Error("Workspace actions overflow their container");
  console.log('data-test="passed"');
 } finally {await browser.close();}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
