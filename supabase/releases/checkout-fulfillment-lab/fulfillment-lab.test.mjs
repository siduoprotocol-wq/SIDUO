import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
const db=new PGlite();
const here=f=>new URL(f,import.meta.url);
const dependency=here("../checkout-inventory-lab/checkout-lab.sql");
const sql=async(s,p=[]) => (await db.query(s,p)).rows[0]?.v;
const uuid=()=>crypto.randomUUID();
try{
 await db.exec(readFileSync(existsSync(dependency)?dependency:here("checkout-lab.sql"),"utf8"));
 await db.exec(readFileSync(here("fulfillment-lab.sql"),"utf8"));
 const [buyer,seller,mediator,outsider,disabled]=Array.from({length:5},uuid);
 const start="2026-12-18T01:00:00Z", receiptAt="2026-12-18T01:01:00Z";
 const item=await sql("insert into siduo_checkout_lab.items(stock,price_units) values(4,500) returning id v");
 await db.query("insert into siduo_checkout_lab.sellers values($1,$2)",[item,seller]);
 await db.query("insert into siduo_checkout_lab.mediators values($1,true),($2,false),($3,true),($4,true)",[mediator,disabled,buyer,seller]);
 const reserve=async()=>await sql("select siduo_checkout_lab.reserve($1,$2,$3,1,$4) v",[buyer,uuid(),item,start]);
 const confirm=id=>sql("select siduo_checkout_lab.record_simulated_receipt($1,$2,500,'SIM',$3) v",[id,uuid(),receiptAt]);
 const prepare=id=>sql("select siduo_checkout_lab.prepare_fulfillment($1) v",[id]);
 const op=(actor,id,action,arg=null)=>sql("select siduo_checkout_lab.fulfillment_operation($1,$2,$3,$4) v",[actor,id,action,arg]);
 const draft=await reserve(); await assert.rejects(prepare(draft.id),/ORDER_NOT_CONFIRMED/);
 async function confirmed(){
   const o=await reserve();assert.equal(await confirm(o.id),"confirmed");
   assert.equal(await prepare(o.id),true);assert.equal(await prepare(o.id),false);
   return o.id;
 }
 const first=await confirmed();
 await assert.rejects(op(outsider,first,"view"),/FULFILLMENT_FORBIDDEN/);
 await assert.rejects(op(buyer,first,"ship","SIM-A000"),/FULFILLMENT_FORBIDDEN/);
 await assert.rejects(op(seller,first,"ship","https://real.example/123"),/FULFILLMENT_INPUT/);
 await assert.rejects(op(buyer,first,"receive"),/NOT_SHIPPED/);
 await assert.rejects(op(buyer,first,"open_case","wrong_item"),/NOT_SHIPPED/);
 const firstShip=await op(seller,first,"ship","SIM-A000");
 assert.deepEqual(firstShip,{shipping:"shipped",label:"SIM-A000",aftercare:null,aftercare_reason:null});
 assert.deepEqual(await op(seller,first,"ship","SIM-A000"),firstShip);
 await assert.rejects(op(seller,first,"ship","SIM-EDIT"),/SHIPMENT_ALREADY_RECORDED/);
 await assert.rejects(op(seller,first,"receive"),/FULFILLMENT_FORBIDDEN/);
 const received=await op(buyer,first,"receive");
 assert.deepEqual(await op(buyer,first,"receive"),received);
 assert.equal(received.shipping,"received");

 const second=await confirmed();
 await op(seller,second,"ship","SIM-B000");
 assert.equal((await op(buyer,second,"open_case","damaged")).aftercare,"open");
 assert.equal((await op(buyer,second,"open_case","damaged")).aftercare,"open");
 for(const actor of [buyer,seller,disabled,outsider])await assert.rejects(op(actor,second,"accept_case"),/FULFILLMENT_FORBIDDEN/);
 await assert.rejects(op(buyer,second,"receive"),/AFTERCARE_PENDING_OR_ACCEPTED/);
 assert.equal((await op(mediator,second,"accept_case")).aftercare,"accepted");
 assert.equal((await op(mediator,second,"accept_case")).aftercare,"accepted");
 await assert.rejects(op(mediator,second,"reject_case"),/AFTERCARE_CASE_CLOSED/);
 await assert.rejects(op(buyer,second,"receive"),/AFTERCARE_PENDING_OR_ACCEPTED/);
 assert.deepEqual((await db.query("select action from siduo_checkout_lab.fulfillment_audit where order_id=$1 order by action",[second])).rows.map(x=>x.action),["accept_case","open_case","ship"]);

 const third=await confirmed();
 await op(seller,third,"ship","SIM-C000");await op(buyer,third,"open_case","delivery_issue");
 assert.equal((await op(mediator,third,"reject_case")).aftercare,"rejected");
 assert.equal((await op(buyer,third,"receive")).shipping,"received");
 assert.equal(await sql("select stock v from siduo_checkout_lab.items where id=$1",[item]),0);
 await db.exec("create role checkout_visitor;set role checkout_visitor;");
 await assert.rejects(op(buyer,third,"view"),/permission denied/);
 await db.exec("reset role");
 console.log("PASS: confirmed checkout → own seller ships → own buyer receives; aftercare pause, neutral mediator, no duplicate audit, no public access or money movement");
}finally{await db.close();}
