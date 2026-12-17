// Build local candidate assets only. This command never publishes and never edits the source checkout.
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
const argv=process.argv.slice(2);
if (argv.length>1 || (argv.length===1 && argv[0]!=='--enable-invite-pilot')) throw Error('Unexpected build arguments');
const enabled=argv.length===1;
const productionOrigin='https://siduoprotocol.com';
const productionEndpoint='https://iboscmmfdiqrmahbeeqg.supabase.co';
const stagingSiteKey="0x4AAAAAAGx3gw5JZDq7Pf87";
const stagingPublishableKey="sb_publishable_57ewmrLYovltAEJhO2LgOA_7bzrSnss";
let js='const config = null;';
if (enabled) {
  const {SIDUO_PROD_TURNSTILE_SITE_KEY:siteKey,SIDUO_PROD_SUPABASE_PUBLISHABLE_KEY:publishableKey}=process.env;
  if (!/^0x4[A-Za-z0-9_-]{12,100}$/.test(siteKey??'') || siteKey===stagingSiteKey) throw Error('A distinct production Turnstile site key is required');
  if (!/^sb_publishable_[A-Za-z0-9_-]{20,120}$/.test(publishableKey??'') || publishableKey===stagingPublishableKey) throw Error('A distinct production Supabase publishable key is required');
  js='const config = location.origin === '+JSON.stringify(productionOrigin)+' ? '+JSON.stringify({endpoint:productionEndpoint,siteKey,publishableKey})+' : null;';
}
const paths=['register.html','registration.js','portal/member/index.html','portal/member/member.js','portal/admin/index.html','portal/admin/admin.js'];
const assets=new Map(paths.map(path=>{
  let data=readFileSync(resolve(path),'utf8');
  if (path.endsWith('.js')) {
    if (data.split('const config = null;').length!==2) throw Error('Expected exactly one disabled config in '+path);
    data=data.replace('const config = null;',js);
  }
  if (data.includes('vzqrbdgdbqfhunuthmiz')||data.includes(stagingSiteKey)||data.includes(stagingPublishableKey)||/sb_secret_[A-Za-z0-9_-]+/.test(data)) throw Error('Unexpected embedded credentials or staging config in '+path);
  return [path,data];
}));
const out=mkdtempSync(join(tmpdir(),'siduo-production-candidate-'));
for (const [path,data] of assets) {
  const file=join(out,path);
  mkdirSync(dirname(file),{recursive:true});
  writeFileSync(file,data,{flag:'wx'});
  if (path.endsWith('.js')) execFileSync(process.execPath,['--check',file],{stdio:'pipe'});
}
console.log(out);
