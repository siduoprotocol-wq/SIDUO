import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";

test("catalogue, inventory and orders remain private and retries do not double-spend stock",async()=>{
 const {PGlite}=await import(process.env.SIDUO_PGLITE_ENTRY
   ? pathToFileURL(process.env.SIDUO_PGLITE_ENTRY).href : "@electric-sql/pglite");
 const db=new PGlite();
 const alice="0x"+"a".repeat(40),bob="0x"+"b".repeat(40),pending="0x"+"c".repeat(40),admin="0x"+"d".repeat(40);
 const sku="test-sku";
 try{
  await db.exec(`create role anon; create role authenticated; create role service_role;
   create table public.registrations(id uuid primary key default gen_random_uuid(),wallet_address text unique not null,chain_id int,status text);
   create table public.admin_wallets(wallet_address text primary key, role text, is_active boolean);`);
  await db.query("insert into public.registrations(wallet_address,chain_id,status) values ($1,56,'approved'),($2,56,'approved'),($3,56,'pending')",[alice,bob,pending]);
  await db.query("insert into public.admin_wallets values ($1,'admin',true)",[admin]);
  await db.exec(await readFile(new URL("../supabase/proposals/member-shop-core.sql",import.meta.url),"utf8"));
  const call=async (f,args,role="service_role")=>{
   await db.exec("set role "+role);
   try{
    return (await db.query(`select siduo_shop_private.${f}(${args.map((_,i)=>"$"+(i+1)).join(",")}) as result`,args)).rows[0].result;
   } finally {await db.exec("reset role");}
  };
  const adjustment=randomUUID(), first=randomUUID();
  await assert.rejects(call("catalog",[alice],"anon"),/permission denied/);
  await assert.rejects(call("catalog",[alice],"authenticated"),/permission denied/);
  await assert.rejects(call("catalog",[pending]),/MEMBER_REQUIRED/);
  await assert.rejects(call("set_product",[alice,sku,"Test product",true]),/ADMIN_REQUIRED/);
  await call("set_product",[admin,sku,"Test product",false]);
  assert.deepEqual(await call("catalog",[alice]),[]);
  await assert.rejects(call("place",[alice,sku,1,randomUUID()]),/ITEM_UNAVAILABLE/);
  await call("set_product",[admin,sku,"Test product",true]);
  assert.deepEqual(await call("adjust",[admin,sku,1,adjustment]),{sku,available:1});
  assert.deepEqual(await call("adjust",[admin,sku,1,adjustment]),{sku,available:1});
  await assert.rejects(call("adjust",[admin,sku,2,adjustment]),/REQUEST_CONFLICT/);
  assert.deepEqual(await call("catalog",[alice]),[{sku,title:"Test product",in_stock:true}]);
  const order=await call("place",[alice,sku,1,first]);
  assert.equal(order.status,"placed");
  assert.equal((await call("place",[alice,sku,1,first])).id,order.id);
  await assert.rejects(call("place",[alice,sku,2,first]),/REQUEST_CONFLICT/);
  await assert.rejects(call("place",[bob,sku,1,randomUUID()]),/ITEM_UNAVAILABLE/);
  assert.deepEqual(await call("list_orders",[bob,false]),[]);
  await assert.rejects(call("list_orders",[bob,true]),/ADMIN_REQUIRED/);
  assert.equal((await call("list_orders",[admin,true])).length,1);
  await assert.rejects(call("advance",[admin,order.id,"fulfilled"]),/INVALID_ORDER_TRANSITION/);
  await call("set_product",[admin,sku,"Test product",false]);
  assert.deepEqual(await call("catalog",[bob]),[]);
  assert.equal((await call("advance",[admin,order.id,"cancelled"])).status,"cancelled");
  assert.equal((await call("advance",[admin,order.id,"cancelled"])).status,"cancelled");
  const {rows:[stock]}=await db.query("select available from siduo_shop_private.products where sku=$1",[sku]);
  assert.equal(stock.available,1);
  const {rows:[event]}=await db.query("select count(*)::int as count from siduo_shop_private.order_events where order_id=$1 and next='cancelled'",[order.id]);
  assert.equal(event.count,1);
  assert.deepEqual(await call("catalog",[bob]),[]);
  await assert.rejects(call("place",[bob,sku,1,randomUUID()]),/ITEM_UNAVAILABLE/);
  await call("set_product",[admin,sku,"Test product",true]);
  assert.deepEqual(await call("catalog",[bob]),[{sku,title:"Test product",in_stock:true}]);
  const next=await call("place",[bob,sku,1,randomUUID()]);
  assert.equal((await call("advance",[admin,next.id,"preparing"])).status,"preparing");
  assert.equal((await call("advance",[admin,next.id,"fulfilled"])).status,"fulfilled");
  await assert.rejects(call("advance",[admin,next.id,"cancelled"]),/INVALID_ORDER_TRANSITION/);
  const {rows:[final]}=await db.query("select available from siduo_shop_private.products where sku=$1",[sku]);
  assert.equal(final.available,0);
  assert.equal((await call("list_orders",[alice,false])).length,1);
  assert.equal((await call("list_orders",[bob,false]))[0].id,next.id);
 } finally {await db.close();}
});

