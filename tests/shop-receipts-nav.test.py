from pathlib import Path
from zipfile import ZipFile
import re,os,subprocess,sys,tempfile
probe="""
shopSession={role:"@@ROLE@@",expiresAt:Date.now()+100000,address:"0x"+"2".repeat(40),token:"fixture"};
renderDashboard({
 items:[{sku:"fixture-platform",title:"练习订单商品",in_stock:true,available:1,is_active:true}],
 orders:[], listings:{mine:[],queue:[],gate:{minimum:"1",revision:1},catalog:[{id:"tea",title:"手工茶杯",description:"白瓷 茶具"}]},
 store:{gate:{minimum:"100",revision:1}}
},@@ADMIN@@);
busyUI(false);
"""
def build(z,role):
    h=z.read("portal/shop/index.html").decode()
    h=re.sub(r'<script\b[^>]*\bsrc="[^"]+"[^>]*></script>',"",h)
    h=re.sub(r'<link rel="stylesheet"[^>]*>',"",h)
    h=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>',"",h)
    css="".join(z.read("portal/shop/"+n).decode() for n in ["shop-gallery-collapse-20261218.css","shop-market-navigation-20261219.css","shop-receipts-nav-20261219.css"])
    h=h.replace("</head>","<style>"+css+"</style></head>")
    js=z.read("portal/shop/shop-receipts-nav-20261219.js").decode()
    js=js.replace('location.origin!=="https://staging.siduoprotocol.com"',"false")
    js=js.replace('pageQuery.get("platform-admin")==="1"', "true" if role=="admin" else "false")
    js=js.replace('import("./incoming-so/shop-incoming-panel.mjs")','''Promise.resolve({
     mountShopIncomingPanel(host){
      const input=document.createElement("input");input.id="stub-receipt-field";
      host.replaceChildren(input);host.hidden=false;return ()=>host.replaceChildren();
     }
    })''')
    assert js.rstrip().endswith("})();")
    return h.replace("</body>","<script>"+js.rstrip()[:-5]+probe.replace("@@ROLE@@",role).replace("@@ADMIN@@","true" if role=="admin" else "false")+"})();</script></body>")
with ZipFile(sys.argv[1]) as a, ZipFile(sys.argv[2]) as b, tempfile.TemporaryDirectory() as temp:
    assert {n for n in a.namelist() if a.read(n)!=b.read(n)}=={"portal/shop/index.html"}
    assert set(b.namelist())-set(a.namelist())=={"portal/shop/shop-receipts-nav-20261219.js","portal/shop/shop-receipts-nav-20261219.css"}
    file=Path(temp)/"fixture.html";file.write_text(build(b,"member"));Path(str(file)+".admin").write_text(build(b,"admin"))
    subprocess.run(["node",str(Path(__file__).with_name("shop-receipts-nav.cjs")),os.environ["CHROMIUM"],str(file)],check=True,timeout=40)
