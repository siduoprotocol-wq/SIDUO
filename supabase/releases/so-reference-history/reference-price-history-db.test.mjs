import {PGlite} from "@electric-sql/pglite";
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {priceView} from "./reference-price-history.mjs";
const db=new PGlite();
await db.exec(`create role service_role; create role anon; create role authenticated;
 create schema siduo_member_internal;
 create table siduo_member_internal.so_reference_price(singleton boolean,version bigint,price numeric,updated_at timestamptz);
 create table siduo_member_internal.so_reference_price_audit(version bigint,actor_wallet text,previous_price numeric,new_price numeric,updated_at timestamptz);
 insert into siduo_member_internal.so_reference_price values(true,0,null,null);`);
await db.exec(await readFile(new URL("./reference-price-history.sql",import.meta.url),"utf8"));
async function snapshot(){return (await db.query("select public.siduo_so_reference_price_history() as result")).rows[0].result;}
await db.exec("set role anon");
await assert.rejects(snapshot(),/permission denied/);
await db.exec("set role service_role");
assert.equal(priceView(await snapshot()).display,"暂无参考价");
await db.exec("reset role");
await db.exec(`insert into siduo_member_internal.so_reference_price_audit values
(1,'private-wallet',null,1,now()-interval '48 hours'),
(2,'private-wallet',1,1.1,now()-interval '22 hours'),
(3,'private-wallet',1.1,1.25,now()-interval '1 hour');
update siduo_member_internal.so_reference_price set version=3,price=1.25,updated_at=
(select updated_at from siduo_member_internal.so_reference_price_audit where version=3);`);
await db.exec("set role service_role");
const feed=await snapshot(),view=priceView(feed);
assert.equal(feed.baseline24h.price,"1");
assert.equal(view.change24h,"+25.00%");
assert.ok(view.path);
assert.equal(feed.points.length,3);
assert.ok(!JSON.stringify(feed).includes("private-wallet"));
await db.close(); console.log("PASS: 7 SQL and display integration assertions");
