import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright");
const src=await readFile(new URL("./destination-panel.mjs",import.meta.url),"utf8");
const a="0x"+"1".repeat(40), b="0x"+"2".repeat(40), outside="0x"+"3".repeat(40);
const html=`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><style>
body{font:16px system-ui;margin:16px;color:#f5f7ff;background:#111827}section{max-width:580px;margin:auto;padding:16px;background:#1e293b;border-radius:12px}
p{overflow-wrap:anywhere}label,input{display:block}input{width:100%;box-sizing:border-box;padding:9px}button{margin:6px 6px 0 0;padding:8px}
</style><p>模拟后台 · 无真实钱包或收款</p><main></main><script type=module>
import {mountDestinationPanel} from "/destination-panel.mjs";
let current={recipient:null,revision:0};
window.calls=[];window.external=(to)=>{current={recipient:to,revision:current.revision+1}};
mountDestinationPanel(document.querySelector("main"),{
  read:async()=>{if(location.search)return Promise.reject(Error("ADMIN_REQUIRED"));return {...current}},
  save:async payload=>{window.calls.push(payload);if(payload.revision!==current.revision)throw Error("INCOMING_DESTINATION_CHANGED");current={recipient:payload.recipient,revision:current.revision+1};return {...current}}
});
</script>`;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
try{
 for(const width of [390,1280]){
  const p=await browser.newPage({viewport:{width,height:780}});p.setDefaultTimeout(5000);
  await p.route("**/*", r=>new URL(r.request().url()).pathname==="/destination-panel.mjs" ?r.fulfill({body:src,contentType:"text/javascript"}):r.fulfill({body:html,contentType:"text/html; charset=utf-8"}));
  await p.goto("https://test.invalid/");const addr=p.getByRole("textbox",{name:"新收款钱包公开地址"}),check=p.getByRole("button",{name:"核对地址"}),yes=p.getByRole("button",{name:"确认变更"}),cancel=p.getByRole("button",{name:"返回修改"}),pause=p.getByRole("button",{name:"暂停收款"});
  assert.equal(await pause.isEnabled(),false);
  await addr.fill("0x0000000000000000000000000000000000000000");await check.click();await p.getByText("请输入有效的 BNB Smart Chain 公开钱包地址。").waitFor();
  await addr.fill(a);await check.click();await p.getByText("请核对完整地址。后续收款将发往："+a).waitFor();await cancel.click();assert.equal(await p.evaluate(()=>window.calls.length),0);
  await check.click();await yes.click();await p.getByText("当前收款钱包："+a).waitFor();
  await addr.fill(b);await check.click();await p.evaluate(x=>window.external(x),outside);await yes.click();await p.getByText("设置已被更新，请核对当前地址后再保存。").waitFor();await p.getByText("当前收款钱包："+outside).waitFor();
  await check.click();await yes.click();await p.getByText("当前收款钱包："+b).waitFor();
  await pause.click();await yes.click();await p.getByText("已暂停收款。").waitFor();
  await p.goto("https://test.invalid/?denied");await p.getByText("暂时无法读取设置，不能保存。").waitFor();assert.equal(await check.isEnabled(),false);
  await p.close();console.log("PASS "+width+"px: verify/cancel/save/rotate/stale update/pause/denied");
 }
}finally{await browser.close()}
