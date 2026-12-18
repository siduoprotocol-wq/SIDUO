"""Exercise both real frontend views in isolated Chromium with local dummy data."""
from pathlib import Path
from zipfile import ZipFile
import re,os,subprocess,sys,tempfile
probe="""
shopSession={role:"@@ROLE@@",expiresAt:Date.now()+100000,address:"0x"+"2".repeat(40),token:"fixture"};
renderDashboard({
 items:[{sku:"fixture-platform",title:"练习订单商品",in_stock:true,available:1,is_active:true}],
 orders:[],
 listings:{mine:[],queue:[],gate:{minimum:"1",revision:1},catalog:[
  {id:"tea",title:"手工茶杯",description:"白瓷 茶具"},
  {id:"book",title:"银纹书签",description:"纪念文具"}
 ]},
 store:{gate:{minimum:"100",revision:1}}
},@@ADMIN@@);
busyUI(false);
"""
def build(z,role):
    h=z.read("portal/shop/index.html").decode()
    h=re.sub(r'<script\b[^>]*\bsrc="[^"]+"[^>]*></script>',"",h)
    h=re.sub(r'<link rel="stylesheet"[^>]*>',"",h)
    h=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>',"",h)
    css="".join(z.read(n).decode() for n in ["portal/shop/shop-gallery-collapse-20261218.css","portal/shop/shop-market-navigation-20261219.css"])
    h=h.replace("</head>","<style>"+css+"</style></head>")
    js=z.read("portal/shop/shop-market-navigation-20261219.js").decode()
    assert js.count('location.origin!=="https://staging.siduoprotocol.com"')==1
    js=js.replace('location.origin!=="https://staging.siduoprotocol.com"',"false")
    js=js.replace("pageQuery.get(\"platform-admin\")===\"1\"", "true" if role=="admin" else "false")
    js=js.replace("const incomingEnabled=true;","const incomingEnabled=false;") # fixture requests no external modules
    assert js.rstrip().endswith("})();")
    js=js.rstrip()[:-5]+probe.replace("@@ROLE@@",role).replace("@@ADMIN@@","true" if role=="admin" else "false")+"})();"
    return h.replace("</body>","<script>"+js+"</script></body>")
with ZipFile(sys.argv[1]) as a, ZipFile(sys.argv[2]) as b, tempfile.TemporaryDirectory() as temp:
    assert {n for n in a.namelist() if a.read(n)!=b.read(n)}=={"portal/shop/index.html"}
    assert set(b.namelist())-set(a.namelist())=={"portal/shop/shop-market-navigation-20261219.js","portal/shop/shop-market-navigation-20261219.css"}
    d=Path(temp);file=d/"fixture.html"
    file.write_text(build(b,"member"));(d/"fixture.html.admin").write_text(build(b,"admin"))
    subprocess.run(["node",str(Path(__file__).with_name("market-browser.cjs")),os.environ["CHROMIUM"],str(file)],check=True,timeout=38)
