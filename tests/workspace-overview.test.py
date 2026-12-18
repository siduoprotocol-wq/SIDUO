"""Exercise shipped navigation in local Chromium; no wallet or remote endpoint is used."""
import re
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile

MEMBER_PROBE = r'''
const status=el("workspace-member-status");
const sim=id=>{ address="0x"+"2".repeat(40); session="local-test-only";
 display({wallet:address, expires_at:Date.now()+10000, registration:{status:id,created_at:Date.now()}}); render(); };
const probeAssert=(test,message)=>{if(!test)throw Error(message);};
sim("pending");
probeAssert(status.textContent==="等待审核"&&el("workspace-jump-shop").hidden&&el("workspace-jump-invite").hidden,"pending gets no invite/shop");
probeAssert(el("workspace-member-next").textContent.includes("不用重复提交"),"pending help");
el("workspace-jump-asset").click();
probeAssert(!document.querySelector("[data-member-section=assets]").hidden,"balance shortcut");
sim("approved");
probeAssert(status.textContent==="已通过审核"&&!el("workspace-jump-shop").hidden&&!el("workspace-jump-invite").hidden,"approved gets shortcuts");
probeAssert(el("workspace-jump-shop").getAttribute("href")==="../shop/","shop path");
el("workspace-jump-invite").click();
probeAssert(!document.querySelector("[data-member-section=invites]").hidden,"invite shortcut");
clear("local logout");
probeAssert(status.textContent===""&&el("workspace-jump-shop").hidden&&el("memberView").hidden,"logout clears overview");
sim("rejected");
probeAssert(status.textContent==="未通过审核"&&el("workspace-jump-shop").hidden,"rejected member");
document.documentElement.dataset.test="passed";
'''
ADMIN_PROBE = r'''
const probeAssert=(test,message)=>{if(!test)throw Error(message);};
const titles={users:"用户管理",wallets:"钱包管理",invites:"邀请关系管理"};
probeAssert(document.querySelectorAll("#console-nav [data-module]").length===9,"all modules retained");
const groupNames=[...document.querySelectorAll("#console-nav .work-group h3")].map(el=>el.textContent);
probeAssert(groupNames.join("|")==="日常管理|平台管理|奖励 · 尚未开放","groups and status");
for(const key of Object.keys(titles)){
 document.querySelector("[data-admin-shortcut="+key+"]").click();
 probeAssert(el("console-heading").textContent===titles[key],"module switches");
 probeAssert(document.activeElement===el("console-heading"),"keyboard focus follows content");
 probeAssert(document.querySelector("[data-module="+key+"]").getAttribute("aria-pressed")==="true","active nav");
}
document.querySelector("[data-module=reward-review]").click();
probeAssert(document.querySelector("[data-areas=reward-review]").textContent.includes("尚未开放"),"rewards copy");
document.documentElement.dataset.test="passed";
'''

def test(z, d, name, snippet):
    html=z.read(f"portal/{name}/index.html").decode()
    js=z.read(f"portal/{name}/{name}-overview-20261218.js").decode()
    css=z.read("portal/workspace-overview-20261218.css").decode()
    html=re.sub(r'<script\b[^>]*\bsrc=["\'][^"\']+["\'][^>]*>\s*</script>',"",html)
    html=html.replace("</head>",'<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'"><style>'+css+'</style></head>')
    js,n=re.subn(r"""location\.origin\s*===\s*["']https://staging\.siduoprotocol\.com["']""","true",js,count=1)
    assert n==1 and js.rstrip().endswith("})();")
    js=js.rstrip()[:-5]+snippet+"})();"
    html=html.replace("</body>","<script>"+js+"</script></body>")
    f=d/f"{name}.html"
    f.write_text(html)
    for width in (390,1250):
        cmd=["node",str(Path(__file__).with_name("local-workspace-chromium.cjs")),
             os.environ.get("CHROMIUM","/usr/bin/chromium"),str(f),str(width)]
        r=subprocess.run(cmd,capture_output=True,text=True,timeout=20)
        assert r.returncode==0 and 'data-test="passed"' in r.stdout,(name,width,r.stderr[-1600:])
        print(f"PASS: {name}, {width}px Chromium, local signed-state fixture, scoped navigation")

if __name__=="__main__":
    with ZipFile(sys.argv[1]) as a, ZipFile(sys.argv[2]) as b, tempfile.TemporaryDirectory() as tmp:
        old=set(a.namelist());new=set(b.namelist())
        assert not old-new and new-old=={
         "portal/workspace-overview-20261218.css","portal/admin/admin-overview-20261218.js","portal/member/member-overview-20261218.js"}
        assert {p for p in old if a.read(p)!=b.read(p)}=={"portal/admin/index.html","portal/member/index.html"}
        test(b,Path(tmp),"member",MEMBER_PROBE)
        test(b,Path(tmp),"admin",ADMIN_PROBE)
