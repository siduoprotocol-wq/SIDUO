// Deliberately binds only loopback. No hosted database, real wallets, payments or credentials.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
const profiles={memberA:"0x"+"a".repeat(40),memberB:"0x"+"b".repeat(40),admin:"0x"+"d".repeat(40)};
const token=/^[0-9a-f-]{36}$/;
const sku=/^[a-z0-9][a-z0-9-]{1,39}$/;
const paths={"/": ["index.html","text/html; charset=utf-8"],"/screen.js":["screen.js","text/javascript; charset=utf-8"],"/screen.css":["screen.css","text/css; charset=utf-8"]};

export async function start() {
 const {PGlite}=await import(process.env.SIDUO_PGLITE_ENTRY?pathToFileURL(process.env.SIDUO_PGLITE_ENTRY).href:"@electric-sql/pglite");
 const db=new PGlite();
 await db.exec(`create role anon; create role authenticated; create role service_role;
 create table public.registrations(id uuid primary key default gen_random_uuid(),wallet_address text unique not null,chain_id int,status text);
 create table public.admin_wallets(wallet_address text primary key,role text,is_active boolean);`);
 await db.query("insert into public.registrations(wallet_address,chain_id,status) values ($1,56,'approved'),($2,56,'approved')",[profiles.memberA,profiles.memberB]);
 await db.query("insert into public.admin_wallets values ($1,'admin',true)",[profiles.admin]);
 for(const name of ["member-shop-core.sql","member-shop-inventory-read.sql"]){
  await db.exec(await readFile(new URL("../../supabase/proposals/"+name,import.meta.url),"utf8"));
 }
 const call=(fn,args)=>db.transaction(async tx=>{
  await tx.exec("set local role service_role");
  return (await tx.query(`select siduo_shop_private.${fn}(${args.map((_,i)=>"$"+(i+1)).join(",")}) as result`,args)).rows[0].result;
 });
 for(const [p,title,stock] of [["demo-notebook","测试商品 · 笔记本",2],["demo-bag","测试商品 · 帆布袋",1]]){
  await call("set_product",[profiles.admin,p,title,true]);
  await call("adjust",[profiles.admin,p,stock,randomUUID()]);
 }
 let origin="";
 const send=(res,c,d)=>{res.writeHead(c,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});res.end(JSON.stringify(d));};
 async function input(req){
  if((req.headers["content-type"]??"").split(";")[0]!=="application/json")throw Error("BAD_INPUT");
  let chunks=[],n=0;
  for await(const x of req){n+=x.length;if(n>4096)throw Error("BAD_INPUT");chunks.push(x);}
  try{const a=JSON.parse(Buffer.concat(chunks));if(!a||Array.isArray(a)||typeof a!=="object")throw Error();return a;}catch{throw Error("BAD_INPUT");}
 }
 const server=createServer(async(req,res)=>{
  try{
   if(req.headers.host!==new URL(origin).host) return send(res,403,{error:"LOCAL_PREVIEW_ONLY"});
   const path=new URL(req.url,origin).pathname;
   if(req.method==="GET" && Object.hasOwn(paths,path)){
    const [file,type]=paths[path], bytes=await readFile(new URL(file,import.meta.url));
    res.writeHead(200,{"Content-Type":type,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});return res.end(bytes);
   }
   if(!path.startsWith("/api/"))return send(res,404,{error:"NOT_FOUND"});
   const user=req.headers["x-demo-profile"];
   if(typeof user!=="string"||!Object.hasOwn(profiles,user))return send(res,403,{error:"CHOOSE_TEST_PROFILE"});
   const actor=profiles[user],isAdmin=user==="admin";
   if(req.method==="GET"){
    if(path==="/api/catalog"&&!isAdmin)return send(res,200,await call("catalog",[actor]));
    if(path==="/api/orders")return send(res,200,await call("list_orders",[actor,isAdmin]));
    if(path==="/api/inventory"&&isAdmin)return send(res,200,await call("inventory",[actor]));
   }
   if(req.method==="POST"){
    if(req.headers.origin!==origin)return send(res,403,{error:"ORIGIN_REQUIRED"});
    const b=await input(req);
    if(path==="/api/place"&&!isAdmin){
     if(!sku.test(b.sku??"")||!Number.isInteger(b.quantity)||b.quantity<1||b.quantity>20||!token.test(b.request??""))throw Error("BAD_INPUT");
     return send(res,200,await call("place",[actor,b.sku,b.quantity,b.request]));
    }
    if(path==="/api/advance"&&isAdmin){
     if(!token.test(b.id??"")||!["preparing","fulfilled","cancelled"].includes(b.next))throw Error("BAD_INPUT");
     return send(res,200,await call("advance",[actor,b.id,b.next]));
    }
    if(path==="/api/adjust"&&isAdmin){
     if(!sku.test(b.sku??"")||!Number.isInteger(b.delta)||b.delta===0||Math.abs(b.delta)>100||!token.test(b.request??""))throw Error("BAD_INPUT");
     return send(res,200,await call("adjust",[actor,b.sku,b.delta,b.request]));
    }
   }
   return send(res,403,{error:"NOT_ALLOWED"});
  }catch(e){
   const allowed=["BAD_INPUT","ITEM_UNAVAILABLE","REQUEST_CONFLICT","INVALID_STOCK_BALANCE","INVALID_ORDER_TRANSITION","ORDER_NOT_FOUND"];
   return send(res,allowed.includes(e.message)?409:500,{error:allowed.includes(e.message)?e.message:"PREVIEW_ERROR"});
  }
 });
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 origin="http://127.0.0.1:"+server.address().port;
 return {origin,close:async()=>{await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));await db.close();}};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 const app=await start();
 console.log("Local-only SIDUO shop preview: "+app.origin);
}
