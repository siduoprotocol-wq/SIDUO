from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import threading,functools,subprocess,json,os
from playwright.sync_api import sync_playwright,expect
server=ThreadingHTTPServer(('127.0.0.1',8766),functools.partial(SimpleHTTPRequestHandler,directory=str(Path(__file__).resolve().parents[1])))
threading.Thread(target=server.serve_forever,daemon=True).start()
binary=os.environ.get('CHROMIUM_EXECUTABLE') or subprocess.check_output(['node','--input-type=module','-e',"import chromium from '/tmp/siduo-browser-deps/node_modules/@sparticuz/chromium/build/index.js'; console.log(await chromium.executablePath());"],text=True).strip()
checks=0
def ck(x,msg):
 global checks
 assert x,msg
 checks+=1
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=binary,args=['--no-sandbox','--disable-gpu','--single-process'])
 page=b.new_page(viewport={'width':390,'height':844});external=[]
 page.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:8766/') else (external.append(r.request.url),r.abort()))
 page.goto('http://127.0.0.1:8766/tests/merchant-phone-qa.html')
 page.get_by_label('商品类别').wait_for()
 page.locator('#closed').click()
 ck(page.get_by_label('商品类别').locator('option[value=recharge]').count()==0,'closed only normal')
 page.locator('#enabled').click()
 page.get_by_label('商品类别').select_option('recharge')
 ck(page.get_by_label('商品交付方式').is_disabled() and page.get_by_label('商品交付方式').input_value()=='digital','recharge digital locked')
 ck(page.get_by_label('充值对象类型').locator('option').count()==1 and page.get_by_label('充值对象类型').input_value()=='phone','phone only')
 page.get_by_label('商品统一名称').fill('合成话费充值')
 page.get_by_label('商品介绍').fill('仅合成数据')
 page.get_by_label('适用地区（可选）').fill('QA')
 page.get_by_label('运营商／服务商（可选）').fill('QA synthetic')
 page.get_by_role('button',name='新增规格').click()
 rows=page.locator('.sku-variant-draft')
 ck(rows.count()==3,'three variants')
 for i,(label,price,stock) in enumerate([('30','3','11'),('40','4','12'),('50','5','13')]):
  row=rows.nth(i);row.get_by_label('规格名称（例：红色 / 30元）').fill(label);row.get_by_label('SO 单件售价（不接受此币种可留空）').fill(price);row.get_by_label('USDT 单件售价（不接受此币种可留空）').fill(str(int(price)+1));row.get_by_label('USDC 单件售价（不接受此币种可留空）').fill(str(int(price)+2));row.get_by_label('可售库存（件／份）').fill(stock)
 rows.nth(2).get_by_label('规格名称（例：红色 / 30元）').fill('40')
 page.get_by_role('button',name='创建规格并提交审核').click()
 ck(not page.locator('#out').inner_text(),'duplicate denom blocked')
 rows.nth(2).get_by_label('规格名称（例：红色 / 30元）').fill('50')
 page.get_by_role('button',name='创建规格并提交审核').click()
 expect(page.locator('#host')).to_contain_text('已提交 3 个独立规格等待审核')
 j=json.loads(page.locator('#out').inner_text());ck(j['kind']=='recharge' and j['targetKind']=='phone' and j['fulfillment']=='digital','phone payload')
 ck([v['label'] for v in j['variants']]==['30','40','50'],'correct denomination values')
 ck([v['stock'] for v in j['variants']]==[11,12,13],'independent stock')
 ck([v['prices']['SO'] for v in j['variants']]==['3000000000000000000','4000000000000000000','5000000000000000000'],'SO independent price')
 ck([v['prices']['USDT'] for v in j['variants']]==['4000000000000000000','5000000000000000000','6000000000000000000'],'USDT independent price')
 ck([v['prices']['USDC'] for v in j['variants']]==['5000000000000000000','6000000000000000000','7000000000000000000'],'USDC independent price')
 ck(page.get_by_role('button',name='创建规格并提交审核').is_disabled(),'duplicate submit disabled')
 ck(not external,'zero external requests')
 b.close()
print(json.dumps({'passed':checks,'external_requests':len(external),'scope':'local actual browser / synthetic seller SKU; no production access'}))
