import {mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {dirname} from "node:path";
const config = {"endpoint":"https://vzqrbdgdbqfhunuthmiz.supabase.co","siteKey":"0x4AAAAAAGx3gw5JZDq7Pf87","publishableKey":"sb_publishable_57ewmrLYovltAEJhO2LgOA_7bzrSnss"};
const dir = process.argv[2];
if (!dir) throw Error("Specify a new output directory");
mkdirSync(dir);
for (const path of ["register.html","registration.js","portal/member/index.html","portal/member/member.js","portal/admin/index.html","portal/admin/admin.js"]) {
  let data = readFileSync(path,"utf8");
  if (path.endsWith(".js")) {
    if(data.split("const config = null;").length !== 2) throw Error(path);
    data = data.replace("const config = null;", "const config = location.origin === 'https://staging.siduoprotocol.com' ? "+JSON.stringify(config)+" : null;");
  } else {
    data = data.replace(/<body[^>]*>/i, '$&<div style="background:#ffda65;color:#142039;text-align:center;padding:10px">SIDUO 测试环境 · 仅使用测试钱包</div>').replaceAll('href="../../"','href="https://siduoprotocol.com/"').replaceAll('href="./index.html"','href="https://siduoprotocol.com/"');
    if(!data.includes('仅使用测试钱包')) throw Error(path);
  }
  mkdirSync(dirname(dir+"/"+path),{recursive:true});
  writeFileSync(dir+"/"+path,data);
}
writeFileSync(dir+"/index.html",'<meta charset="utf-8"><title>SIDUO 测试环境</title><h1>SIDUO 测试环境</h1><a href="./register.html">邀请注册</a> · <a href="./portal/member/">会员登录</a>');
writeFileSync(dir+"/robots.txt","User-agent: *\nDisallow: /\n");
