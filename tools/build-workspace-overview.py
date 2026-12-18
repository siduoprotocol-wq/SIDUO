#!/usr/bin/env python3
"""Build a test-only UI overlay; the data, wallet and authorization flows are unchanged."""
import sys
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

BASE="7efe9a77c811f149ba8becc597576922e15f598fbe27da9bdf67fa0757a30670"
MHTML="portal/member/index.html"
AHTML="portal/admin/index.html"
MBASE="portal/member/member-benefits-20261218.js"
ABASE="portal/admin/admin-referral-candidate-20261218.js"
MNEW="portal/member/member-overview-20261218.js"
ANEW="portal/admin/admin-overview-20261218.js"
CSS="portal/workspace-overview-20261218.css"

STYLES=""".work-overview{margin:1.15rem 0;padding:1rem;border:1px solid #465c7c;background:#16263e;border-radius:14px;color:#e9f1ff}
.work-overview h2,.work-group h3{margin:0 0 .45rem;color:#f2f6ff}
.work-overview p{margin:.45rem 0 .85rem;color:#becfe4;line-height:1.55}
.work-overview strong{color:#ffdd86}
.work-actions{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr));gap:.65rem}
.work-actions button,.work-actions a{display:flex;align-items:flex-start;flex-direction:column;gap:.3rem;text-align:left;padding:.8rem;border-radius:9px;border:1px solid #627e9f;background:#253b58;color:#fff;font:inherit;line-height:1.45;text-decoration:none;min-width:0;margin:0!important}
.work-actions span{font-weight:700}.work-actions small{color:#d1def0;font-size:.85rem}
.work-actions :focus-visible,#console-nav :focus-visible{outline:3px solid #ffdd86;outline-offset:2px}
.work-actions[hidden],.work-overview [hidden]{display:none!important}
#console-nav.work-groups{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:1rem;align-items:start}
.work-group h3{font-size:.9rem}.work-group div{display:flex;flex-wrap:wrap;gap:.45rem}
#workspace-member-status{display:inline-block;font-size:1.05rem}
"""
MEMBER="""<section class="work-overview" aria-labelledby="workspace-member-title">
  <h2 id="workspace-member-title">会员首页</h2>
  <p>审核状态：<strong id="workspace-member-status" role="status"></strong></p>
  <p id="workspace-member-next"></p>
  <div class="work-actions">
    <button type="button" id="workspace-jump-asset"><span>查 SO 余额</span><small>查看当前钱包的链上余额</small></button>
    <button type="button" id="workspace-jump-invite" hidden><span>邀请朋友</span><small>生成个人链接或查看邀请记录</small></button>
    <a href="../shop/" id="workspace-jump-shop" hidden><span>逛会员商城</span><small>浏览已上架商品</small></a>
  </div>
</section>"""
ADMIN="""<section class="work-overview" aria-labelledby="workspace-admin-title">
  <h2 id="workspace-admin-title">常用工作</h2>
  <p>先选择已授权的钱包，再开始处理。打开下列模块本身不会要求签名。</p>
  <div class="work-actions">
    <button type="button" data-admin-shortcut="users"><span>处理会员申请</span><small>进入待审核队列</small></button>
    <button type="button" data-admin-shortcut="wallets"><span>查会员和 SO</span><small>按钱包查资料及链上余额</small></button>
    <button type="button" data-admin-shortcut="invites"><span>管理邀请码</span><small>生成、查询和撤销未使用的邀请码</small></button>
  </div>
</section>"""

def swap(s, old, new):
    if s.count(old)!=1: raise ValueError(f"Source drift near {old[:55]!r}")
    return s.replace(old,new,1)

def decorate_html(s, content, anchor, old_js, new_js):
    s=swap(s,anchor,anchor+"\n"+content)
    s=swap(s,"</head>",'<link rel="stylesheet" href="../workspace-overview-20261218.css">\n</head>')
    return swap(s,f"./{Path(old_js).name}",f"./{Path(new_js).name}")

def admin_html(s):
    s=decorate_html(s,ADMIN,'<select id="walletPicker" style="max-width:100%;padding:8px;"><option value="" data-zh="请选择已安装的钱包" data-en="Select an installed wallet">请选择已安装的钱包</option></select></div>',ABASE,ANEW)
    import re
    def group(match):
        got=re.findall(r'<button[^>]* data-module="([^"]+)"[^>]*>[^<]+</button>',match[0])
        all_buttons=re.findall(r'<button[^>]* data-module="[^"]+"[^>]*>[^<]+</button>',match[0])
        buttons=dict(zip(got,all_buttons,strict=True))
        parts=[("日常管理",["users","wallets","invites"]),
               ("平台管理",["stats","announcements","permissions","audit"]),
               ("奖励 · 尚未开放",["reward-review","reward-records"])]
        if set(buttons)!=set(k for _,keys in parts for k in keys):raise ValueError("Unknown admin modules")
        return '<nav id="console-nav" class="work-groups" aria-label="后台模块">'+''.join(
            '<section class="work-group"><h3>'+label+'</h3><div>'+''.join(buttons[k] for k in keys)+'</div></section>'
            for label,keys in parts)+"</nav>"
    s,n=re.subn(r'<nav id="console-nav"[^>]*>.*?</nav>',group,s)
    if n!=1:raise ValueError("Missing admin navigation")
    return swap(s,'<h2 id="console-heading">','<h2 id="console-heading" tabindex="-1">')

def member_js(s):
    s=swap(s,'  function clearOwnRead(){','''  function jumpWorkspace(page){
    if(!session||(page==="invites"&&!eligible))return;
    showMemberPage(page);
    document.querySelector("[data-member-module="+page+"]")?.focus();
  }
  el("workspace-jump-asset").onclick=()=>jumpWorkspace("assets");
  el("workspace-jump-invite").onclick=()=>jumpWorkspace("invites");
  function clearOwnRead(){
    el("workspace-member-status").textContent="";
    el("workspace-member-next").textContent="";''')
    s=swap(s,'    const shop = el("memberShop");','''    el("workspace-jump-invite").hidden=!session||!eligible;
    el("workspace-jump-shop").hidden=!session||!eligible;
    const shop = el("memberShop");''')
    return swap(s,'    el("reviewStatus").textContent = names[record.status];','''    el("reviewStatus").textContent = names[record.status];
    el("workspace-member-status").textContent=eligible?"已通过审核":names[record.status];
    el("workspace-member-next").textContent=eligible?"邀请和商城已可使用。开店及上架条件请查看商城。":
      record.status==="pending"?"申请已提交，等待管理员审核；不用重复提交。":"申请未通过；邀请和商城入口暂不可用。";''')

def admin_js(s):
    return swap(s,'  function clearConsole(){','''  for(const button of document.querySelectorAll("[data-admin-shortcut]"))button.onclick=()=>{
    const module=button.dataset.adminShortcut;
    if(!["users","wallets","invites"].includes(module))return;
    showModule(module);
    el("console-heading").focus();
  };
  function clearConsole(){''')

def build(src,out):
    if out.exists() or sha256(src.read_bytes()).hexdigest()!=BASE:
        raise ValueError("Use the approved staging baseline and a new output")
    with ZipFile(src) as z:
        names=z.namelist()
        if len(set(names))!=len(names) or {MNEW,ANEW,CSS}&set(names):
            raise ValueError("Duplicate output file")
        m,a=(z.read(f).decode() for f in (MBASE,ABASE))
        staging="https://staging.siduoprotocol.com"
        if not all(staging in s and "https://siduoprotocol.com" not in s for s in (m,a)):
            raise ValueError("Expected test-only apps")
        replaces={MHTML:decorate_html(z.read(MHTML).decode(),MEMBER,'<div id="memberView" hidden>',MBASE,MNEW),
                  AHTML:admin_html(z.read(AHTML).decode())}
        additions={MNEW:member_js(m),ANEW:admin_js(a),CSS:STYLES}
        with ZipFile(out,"x") as w:
            for i in z.infolist():
                w.writestr(i,replaces[i.filename].encode() if i.filename in replaces else z.read(i))
            for path,data in additions.items():w.writestr(path,data.encode())

if __name__=="__main__":
    build(Path(sys.argv[1]),Path(sys.argv[2]))
