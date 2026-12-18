"""Patch the verified staging ZIP only; never deploy from this command."""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

p=ArgumentParser()
p.add_argument("staging_zip", type=Path)
p.add_argument("output", type=Path)
p.add_argument("--enable-fixtures", action="store_true")
args=p.parse_args()
known="0a5e3ac0b6a4d6d6ef43aae42b3872e553452966e2317adf65de2c58f29deb3a"
if sha256(args.staging_zip.read_bytes()).hexdigest()!=known:
    raise SystemExit("Not the verified staging baseline. Check the current test deployment first.")
if args.output.resolve()==args.staging_zip.resolve():
    raise SystemExit("Refusing to overwrite the rollback package.")
here=Path(__file__).resolve().parent
shop="portal/shop/"
assets=("shop-incoming-panel.mjs","admin-preview-client.mjs","member-preview-client.mjs","admin-preview.mjs")
def once(text,old,new):
    if text.count(old)!=1:
        raise ValueError("Unexpected staging anchor: "+old)
    return text.replace(old,new)

with ZipFile(args.staging_zip) as z:
    index=z.read(shop+"index.html").decode()
    js=z.read(shop+"shop-gallery-collapse-20261218.js").decode()
    if "https://staging.siduoprotocol.com" not in js or "vzqrbdgdbqfhunuthmiz.supabase.co" not in js:
        raise SystemExit("Unexpected host or API scope.")
    index=once(index,"./shop-gallery-collapse-20261218.js","./shop-incoming-fixture-20261218.js")
    index=once(index,"</main>",'<section id="incoming-so-preview" hidden></section>\n</main>')
    js=once(js,' let myMode=false, listingsReady=false, storeReady=false;', ''' let myMode=false, listingsReady=false, storeReady=false;
 const incomingEnabled=FLAG;
 let incomingMount, incomingSession;
 function syncIncoming(active){
  const host=el("incoming-so-preview"), current=active&&incomingEnabled?shopSession:null;
  if(current===incomingSession)return;
  incomingMount?.();incomingMount=undefined;incomingSession=current;
  host.replaceChildren();host.hidden=true;
  if(!current)return;
  const get=()=>shopSession===current&&incomingSession===current&&Date.now()<current.expiresAt?current.token:null;
  import("./incoming-so/shop-incoming-panel.mjs").then(mod=>{
   if(!get())return;
   incomingMount=mod.mountShopIncomingPanel(host,{site:location.origin,enabled:incomingEnabled,scope:current.role,
    actor:current.address,sessionToken:get,publishableKey:config.publishableKey,
    signMessage:async(message,actor)=>{
     const wallet=wallets?.current();
     async function same(){
      if(!get()||!wallet||provider!==wallet||wallets.current()!==wallet)throw Error("ADMIN_SESSION_CHANGED");
      const [a,c]=await Promise.all([wallet.request({method:"eth_accounts"}),wallet.request({method:"eth_chainId"})]);
      if(!get()||wallets.current()!==wallet||a?.[0]?.toLowerCase()!==actor||c!=="0x38")throw Error("ADMIN_SESSION_CHANGED");
     }
     await same();
     const hex=Array.from(new TextEncoder().encode(message),n=>n.toString(16).padStart(2,"0")).join("");
     const signature=await wallet.request({method:"personal_sign",params:["0x"+hex,actor]});
     await same();return signature;
    }});
  }).catch(()=>{if(get()){host.hidden=false;host.textContent="SO 模拟收款入口暂不可用。";}});
 }'''.replace("FLAG","true" if args.enable_fixtures else "false"))
    js=once(js,'  el("listing-catalog-panel").hidden=!member||myMode||!listingsReady;',
        '  syncIncoming(member||platform);\n  el("listing-catalog-panel").hidden=!member||myMode||!listingsReady;')
    additions={shop+"shop-incoming-fixture-20261218.js":js.encode(),
        **{shop+"incoming-so/"+name:(here/name).read_bytes() for name in assets}}
    if any(name in z.namelist() for name in additions):
        raise SystemExit("Refusing to replace existing assets.")
    with ZipFile(args.output,"x",ZIP_DEFLATED) as out:
        for name in z.namelist():
            out.writestr(name,index.encode() if name==shop+"index.html" else z.read(name))
        for name,data in additions.items():out.writestr(name,data)
