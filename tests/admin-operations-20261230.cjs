const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const h=fs.readFileSync('portal/admin/index.html','utf8');
const js=fs.readFileSync('portal/admin/admin-module-permissions-20261222.js','utf8');
for(const id of ['admin-tab-operations','admin-operations','ops-today','ops-total','ops-approved','ops-pending','ops-refresh','ops-business-state','ops-orders']){
  assert.equal((h.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id);
}
assert.match(h,/id="admin-tab-operations"[^>]*hidden/);
assert.match(h,/id="admin-operations" hidden/);
assert.match(h,/未同步不代表零访问/);
assert.match(h,/siteTag~in=06e7e98de5054304a8cdaf8322a979fd&amp;excludeBots=Yes/);
assert.match(js,/if\(selected!=="operations"\)clearOperations\(\)/);
assert.match(js,/el\("admin-tab-operations"\).hidden=true;el\("admin-operations"\).hidden=true;clearOperations\(\)/);
const block=js.slice(js.indexOf('  let operationsSerial=0;'),js.indexOf('  el("admin-tab-wallet-stats").onclick'));
const scopes=js.slice(js.indexOf('  function scopeCan(section){'),js.indexOf('  async function permissionApi(body)'));
const elements=Object.fromEntries(['admin-tab-operations','admin-operations','ops-today','ops-total','ops-approved','ops-pending','ops-refresh','ops-business-state','ops-orders'].map(k=>[k,{hidden:k==='admin-operations',disabled:false,textContent:'—'}]));
let calls=0, resolve;
const c=vm.createContext({Date,Number,Error,Boolean,el:k=>elements[k],epoch:1,adminSession:{expiresAt:Date.now()+60000},adminScope:{super_admin:true,system:true,members:true,mall:true},feedTime:()=> '2026/12/30 08:00:00',showSection(){elements['admin-operations'].hidden=false},openUnifiedShop(){},dailyPriceRequest(...args){calls++;assert.equal(args[2],'wallet_binding_stats');return new Promise(r=>resolve=r);}});
vm.runInContext(scopes+block+'\nthis.refresh=refreshOperations;this.clear=clearOperations;this.scope=scopeCan;',c);
(async()=>{
 assert.equal(c.scope('operations'),true);
 c.adminScope={super_admin:false,system:true,members:true};assert.equal(c.scope('operations'),false);elements['admin-operations'].hidden=false;await c.refresh();assert.equal(calls,0);
 c.adminScope={super_admin:true,system:true,members:true,mall:true};const t=c.refresh();resolve({today:1,total:6,approved:5,pending:1});await t;assert.equal(elements['ops-total'].textContent,'6');
 const q=c.refresh();resolve({today:9,total:6,approved:5,pending:1});await q;assert.equal(elements['ops-total'].textContent,'—');assert.match(elements['ops-business-state'].textContent,/无法读取/);
 const another=c.refresh();c.epoch++;c.clear();resolve({today:1,total:6,approved:5,pending:1});await another;assert.equal(elements['ops-total'].textContent,'—');assert.equal(elements['ops-refresh'].disabled,false);
 const late=c.refresh();elements['admin-operations'].hidden=true;c.clear();resolve({today:1,total:6,approved:5,pending:1});await late;assert.equal(elements['ops-approved'].textContent,'—');
 console.log('PASS: navigation, role exclusion, data validation, late sessions and section changes, unknown traffic display.');
})().catch(e=>{console.error(e);process.exitCode=1});
