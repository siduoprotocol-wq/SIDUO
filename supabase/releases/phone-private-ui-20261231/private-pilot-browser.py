import os, subprocess, threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parent
class H(SimpleHTTPRequestHandler):
 def __init__(self,*a,**k): super().__init__(*a,directory=str(root),**k)
 def log_message(self,*a): pass
srv=ThreadingHTTPServer(('127.0.0.1',18747),H)
threading.Thread(target=srv.serve_forever,daemon=True).start()
chromium=subprocess.check_output(['node','--input-type=module','-e',"import c from '/tmp/siduo-browser-deps/node_modules/@sparticuz/chromium/build/index.js';console.log(await c.executablePath())"]).decode().strip()
n=0
def ok(x):
 global n
 assert x;n+=1
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=chromium,args=['--no-sandbox','--disable-gpu','--single-process'])
 page=b.new_page(viewport={'width':390,'height':844})
 outside=[]
 page.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:18747/') else (outside.append(r.request.url),r.abort()))
 page.goto('http://127.0.0.1:18747/private-pilot-browser.html')
 expect(page.get_by_text('原商城结算入口（只测试 UI）',exact=False)).to_be_visible()
 ok(page.locator('#pilot').inner_text().find('售价 3 USDT')>=0)
 ok(page.evaluate("opened[0].phonePilot.request==='00400000-0000-4000-8000-000000000002'"))
 ok(page.evaluate("opened[0].phonePilot.orderId==='00400000-0000-1000-8000-000000000001'"))
 ok(page.evaluate("opened[0].currency_policy.allowed.length===1 && opened[0].price_so===null"))
 ok(page.evaluate("document.documentElement.scrollWidth<=innerWidth"))
 page.evaluate("draw('outside')");ok(page.locator('#pilot').inner_text()=='');ok(page.evaluate('opened.length===0'))
 page.evaluate("draw('seller')")
 expect(page.get_by_role('button',name='提交单笔话费商品审核')).to_be_visible()
 page.get_by_role('button',name='提交单笔话费商品审核').click()
 expect(page.locator('#pilot')).to_contain_text('提交结果待核验')
 ok(page.evaluate("calls[1].op==='pilot_create'&&calls[1].payload.variants.length===1&&calls[1].payload.variants[0].stock===1"))
 ok(page.evaluate("calls[1].payload.variants[0].prices.USDT==='3000000000000000000'&&calls[1].request==='00400000-0000-4000-8000-000000000010'"))
 ok(page.locator('input').is_disabled())
 page.get_by_role('button',name='提交单笔话费商品审核').click()
 expect(page.locator('#pilot')).to_contain_text('已提交指定话费商品')
 ok(page.evaluate('JSON.stringify(calls[1])===JSON.stringify(calls[2])'))
 ok(page.get_by_role('button',name='提交单笔话费商品审核').is_disabled())
 ok(page.evaluate("document.documentElement.scrollWidth<=innerWidth"))
 page.evaluate("draw('consumed')")
 page.get_by_role('button',name='查看原订单').click()
 ok(page.evaluate("opened[0]==='00400000-0000-1000-8000-000000000001'"))
 page.evaluate("draw('closed')");ok(page.locator('#pilot').inner_text().find('尚未开放')>=0)
 ok(not outside)
 b.close()
srv.shutdown()
print('PASS',n,'real Chromium mobile pilot UI checks, no external requests')
