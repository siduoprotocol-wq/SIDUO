"""Emit only the allowlisted Pages assets, with deterministic ZIP metadata."""
from pathlib import Path
from sys import argv
from zipfile import ZipFile, ZipInfo
import re

here = Path(__file__).resolve().parent
shop = here.parents[1] / 'portal/shop'
source = (shop / 'shop.js').read_text()
html = (shop / 'index.html').read_text()
host = 'https://mall-checkout-qa.siduo-staging.pages.dev'


def section(text, start, end):
    if text.count(start) != 1:
        raise ValueError(start)
    i = text.index(start)
    return text[i:text.index(end, i)]


components = ''.join([
    section(source, ' function node(', ' function syncButtons('),
    section(source, ' function reconcile(', ' const photoTypes='),
    section(source, ' function simulatedCheckout(', ' function renderListings(')
]).replace('https://mall.test', host)
catalog = section(source, '  if(!adm)reconcile(el("listing-catalog")', '\n }')
catalog = catalog.replace('if(!adm)', '').replace(',photoGallery(item,false)', '')
js = (here / 'demo.js').read_text().replace('/* MALL_COMPONENTS */', components).replace('/* MALL_CATALOG */', catalog)
page = html[:html.index('<meta http-equiv=')] + """<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>SIDUO 会员商城 · 模拟结账</title><link rel="stylesheet" href="/shop.css">
<script defer src="/shop.js"></script></head>
<body><main><header><p class="label">SIDUO / 公开演示</p><h1>会员商城 · 模拟结账</h1>
<p>仅演示页面操作，不连接钱包、不验证付款、不记账、不发货。</p></header>
<section class="roles"><div class="row">"""
page += section(html, '<button id="member"', '<button id="own-shop"').replace('进入会员商城', '进入会员商城（模拟）').replace('aria-pressed="true"', 'class="primary"')
page += '</div></section>\n' + section(html, '<p id="status"', '<section id="store-settings"').replace('仅展示已审核上架的商品。试运行期间暂不支持真实付款和发货。', '以下均为虚拟商品，币种和金额仅供演示。')
page += '</main></body></html>'
assets = {'index.html': page, 'shop.css': (shop / 'shop.css').read_text(), 'shop.js': js,
          '_worker.js': (here / 'worker.mjs').read_text()}
for name, text in assets.items():
    if re.search(r'https?://|supabase|sb_publishable|0x[0-9a-f]{40}|ethereum|wallet|personal_sign|localStorage|sessionStorage|XMLHttpRequest|WebSocket|sendBeacon|(?<!new )url\(', text.replace(host, ''), re.I):
        raise ValueError(name)
    if name != '_worker.js' and 'fetch(' in text:
        raise ValueError(name)
out = Path(argv[1])
out.mkdir(exist_ok=False, parents=True)
with ZipFile(out.with_suffix('.zip'), 'x') as archive:
    for name, text in assets.items():
        data = text.encode()
        (out / name).write_bytes(data)
        archive.writestr(ZipInfo(name), data)
