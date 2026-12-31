from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import subprocess, json, threading, functools, os
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
server=ThreadingHTTPServer(('127.0.0.1',8765),functools.partial(SimpleHTTPRequestHandler,directory=str(Path(__file__).resolve().parents[1])))
threading.Thread(target=server.serve_forever,daemon=True).start()
base='http://127.0.0.1:8765/tests/phone-recipient-browser-qa.html'
binary=os.environ.get('CHROMIUM_EXECUTABLE') or subprocess.check_output(['node','--input-type=module','-e',"import chromium from '/tmp/siduo-browser-deps/node_modules/@sparticuz/chromium/build/index.js'; console.log(await chromium.executablePath());"],text=True).strip()
checks=0; external=[]
def ck(ok,label):
 global checks
 assert ok, label
 checks+=1
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=binary,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote','--single-process'])
 page=browser.new_page(viewport={'width':390,'height':844})
 page.route('**/*',lambda route:route.continue_() if route.request.url.startswith('http://127.0.0.1:8765/') else (external.append(route.request.url),route.abort()))
 page.on('dialog',lambda dialog:dialog.accept())
 page.goto(base)
 page.locator('#offer input[type=tel]').wait_for()
 sel=page.locator('#denom'); phone=page.locator('#offer input[type=tel]'); note=page.locator('#message'); logs=page.locator('#evidence')
 test_phone='+12025550123'
 ck(page.locator('#qty').input_value()=='1','fixed quantity')
 ck(page.locator('#qty').evaluate('(n)=>n.readOnly'),'readonly quantity')
 page.locator('#reserve').click();expect(note).to_contain_text('有效手机号');ck('reserve' not in logs.inner_text(),'no order for invalid phone')
 def start(denom,asset,credit=False):
  page.locator('#reset').click();sel.select_option(denom);page.locator('#asset').select_option(asset)
  if credit:page.locator('#credits').check()
  expect(page.locator('#offer')).to_contain_text('充值面额：'+denom)
  phone.fill(test_phone);page.locator('#reserve').click();expect(note).to_contain_text('合成订单已创建');ck(phone.input_value()=='','phone cleared')
  ck(logs.inner_text().splitlines()[0].startswith('prepare '+asset+' '+denom),'exact denom and same order')
  ck(logs.inner_text().splitlines()[1]==('mixed reserve after prepare' if credit else 'ordinary reserve after prepare'),'prepare before reserve')
 def open_role(role):
  section=page.locator('#'+role);section.get_by_role('button',name='话费充值资料与交付').click();expect(section).to_contain_text('充值面额');return section
 start('30','USDT')
 buyer=open_role('buyer');expect(buyer).to_contain_text(test_phone);ck(True,'buyer sees own number')
 seller=open_role('seller');ck(test_phone not in seller.inner_text(),'unpaid seller masked')
 admin=open_role('admin');ck(test_phone not in admin.inner_text(),'unpaid reviewer masked')
 page.locator('#reserve').click();expect(note).to_contain_text('禁止重复创建');ck(logs.inner_text().count('reserve')==1,'no duplicate order')
 page.locator('#paid').click();seller=open_role('seller');ck(test_phone not in seller.inner_text(),'paid unclaimed seller masked')
 seller.get_by_role('button',name='领取本单充值任务').click();expect(seller).to_contain_text(test_phone);ck(logs.inner_text().count('first claim')==1,'single claim')
 ck(not seller.get_by_role('button',name='领取本单充值任务').count(),'no duplicate claim control')
 seller.get_by_placeholder('实际充值服务商').fill('QA only');seller.get_by_placeholder('真实充值成功凭证号').fill('QA-TEST-REF-001')
 seller.get_by_role('button',name='登记真实充值成功').click();expect(logs).to_contain_text('synthetic service declared');ck(True,'actual DOM completion control')
 seller=open_role('seller');ck(test_phone not in seller.inner_text(),'seller masked after delivery')
 buyer=open_role('buyer');expect(buyer).to_contain_text('QA-TEST-REF-001');ck(True,'buyer proof')
 admin=open_role('admin');expect(admin).to_contain_text('QA-TEST-REF-001');ck(True,'reviewer proof')
 page.locator('#accept').click();page.locator('#settle').click();expect(note).to_contain_text('号码及凭证隐藏')
 for role in ['buyer','seller','admin']:
  x=open_role(role);ck(test_phone not in x.inner_text() and 'QA-TEST-REF-001' not in x.inner_text(),'terminal data hidden '+role)
 start('40','USDC');page.locator('#paid').click();page.locator('#refund').click();seller=open_role('seller');ck(not seller.get_by_role('button',name='领取本单充值任务').count(),'refund blocks claim');ck(test_phone not in seller.inner_text(),'refund hides number')
 start('50','SO',True);page.locator('#reserve').click();expect(note).to_contain_text('禁止重复创建');ck(logs.inner_text().count('mixed reserve')==1,'mixed no duplicate')
 page.locator('#paid').click();seller=open_role('seller');seller.get_by_role('button',name='领取本单充值任务').click();expect(seller).to_contain_text(test_phone)
 seller.get_by_placeholder('实际充值服务商').fill('QA only');seller.get_by_placeholder('真实充值成功凭证号').fill('QA-TEST-MIXED')
 seller.get_by_role('button',name='登记真实充值成功').click();expect(logs).to_contain_text('synthetic service declared');ck(True,'mixed seller completion')
 page.locator('#accept').click();page.locator('#settle').click();expect(logs).to_contain_text('synthetic terminal settlement');ck(True,'mixed terminal')
 start('30','SO');ck('ordinary' in logs.inner_text(),'SO optional credit off')
 ck(not external,'zero external network')
 ck(page.evaluate('document.documentElement.scrollWidth<=innerWidth'),'mobile no horizontal overflow')
 browser.close()
print(json.dumps({'passed':checks,'external_requests':len(external),'scope':'local actual browser / synthetic data; no real payment, no telecom service, no staging or production modifications'}))
