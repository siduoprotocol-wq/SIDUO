#!/usr/bin/env python3
"""Apply the benefits patch or produce a staging-only overlay with a pinned base."""
import argparse
import hashlib
from pathlib import Path
from zipfile import ZipFile

BASE_SHA = "1d714923b1b1fd767ad1743560f2b1d91382a68789e08d14f140e91c00d2a93f"
HTML = "portal/member/index.html"
STAGE_JS = "portal/member/member-phone-20261218.js"
STAGE_NEXT = "portal/member/member-benefits-20261218.js"

def replace_once(s, old, new):
    if s.count(old) != 1:
        raise ValueError(f"Unexpected source near {old[:64]!r}")
    return s.replace(old, new, 1)

def patch_html(h, stage):
    h = replace_once(h,
        '<p id="benefit-status"></p><p>会员等级尚未启用。已通过审核可生成个人邀请链接，也可进入会员商城试运行。</p>',
        '''<p id="benefit-status" aria-live="polite"></p>
          <p>会员等级：暂不分级。当前权益按审核状态开放。</p>
          <p id="member-benefits-restricted" hidden>会员审核通过后，可使用个人邀请和会员商城。</p>
          <div id="member-benefits-granted" hidden>
            <p>可生成个人邀请链接、查看自己的邀请记录，并进入会员商城试运行。</p>
            <p>开店和上架有各自的资格要求，以商城页面为准。会员审核通过不代表已获得 SO。</p>
            <button type="button" class="provider-choice" id="member-benefits-invites">前往邀请中心</button>
            <a class="provider-choice" href="../shop/">进入会员商城</a>
          </div>''')
    return replace_once(h, "./member-phone-20261218.js" if stage else "./member.js?v=member-rewards-20261218",
                           "./member-benefits-20261218.js" if stage else "./member.js?v=member-benefits-20261218")

def patch_js(s):
    s=replace_once(s,'  function clearOwnRead(){',
        '  el("member-benefits-invites").onclick=()=>{\n    if(!session||!eligible)return;\n    showMemberPage("invites");\n    document.querySelector("[data-member-module=invites]")?.focus();\n  };\n  function clearOwnRead(){')
    return replace_once(s,'    const shop = el("memberShop");',
        '    el("member-benefits-granted").hidden = !session || !eligible;\n    el("member-benefits-restricted").hidden = !session || eligible;\n    const shop = el("memberShop");')

def overlay(path, out):
    if path.resolve()==out.resolve() or out.exists():
        raise ValueError("Choose a fresh output archive")
    if hashlib.sha256(path.read_bytes()).hexdigest()!=BASE_SHA:
        raise ValueError("This is not the approved staging baseline")
    with ZipFile(path) as base:
        names=base.namelist()
        if len(set(names))!=len(names) or STAGE_NEXT in names:
            raise ValueError("Duplicate member asset")
        oldjs=base.read(STAGE_JS).decode()
        if 'https://staging.siduoprotocol.com' not in oldjs or 'https://siduoprotocol.com' in oldjs:
            raise ValueError("Not an isolated staging build")
        html=patch_html(base.read(HTML).decode(),True)
        newjs=patch_js(oldjs)
        with ZipFile(out,"x") as output:
            for info in base.infolist():
                output.writestr(info,html.encode() if info.filename==HTML else base.read(info))
            output.writestr(STAGE_NEXT,newjs.encode())

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--staging-source", type=Path)
    p.add_argument("--staging-output", type=Path)
    p.add_argument("--patch-worktree",action="store_true")
    a=p.parse_args()
    if a.patch_worktree and not a.staging_source and not a.staging_output:
        doc=Path(HTML); script=Path("portal/member/member.js")
        page=patch_html(doc.read_text(),False)
        logic=patch_js(script.read_text())
        doc.write_text(page); script.write_text(logic)
    elif not a.patch_worktree and a.staging_source and a.staging_output:
        overlay(a.staging_source,a.staging_output)
    else:
        p.error("Select a single mode")
