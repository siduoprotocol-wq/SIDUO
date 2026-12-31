import subprocess,threading
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parent
class H(SimpleHTTPRequestHandler):
 def __init__(self,*a,**k):super().__init__(*a,directory=str(root),**k)
 def log_message(self,*a):pass
srv=ThreadingHTTPServer(('127.0.0.1',18748),H);threading.Thread(target=srv.serve_forever,daemon=True).start()
chrome=subprocess.check_output(['node','--input-type=module','-e',"import c from '/tmp/siduo-browser-deps/node_modules/@sparticuz/chromium/build/index.js';console.log(await c.executablePath())"]).decode().strip()
n=0
def ok(x):
 global n
 assert x;n+=1
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=chrome,args=['--no-sandbox','--disable-gpu','--single-process']);page=b.new_page(viewport={'width':390,'height':844});outside=[]
 page.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:18748/') else (outside.append(r.request.url),r.abort()))
 page.goto('http://127.0.0.1:18748/reviewer-ui-qa.html')
 expect(page.get_by_role('button',name='连接审核钱包')).to_be_visible();ok(page.get_by_role('button',name='签名登录审核').is_disabled())
 ok(page.evaluate('closedApiNoNetwork()'))
 page.get_by_role('button',name='连接审核钱包').click();expect(page.get_by_role('button',name='签名登录审核')).to_be_enabled()
 ok(page.evaluate("methods.filter(x=>x.method==='personal_sign').length===0"))
 page.get_by_role('button',name='签名登录审核').click();expect(page.get_by_role('button',name='批准记录')).to_be_visible()
 ok(page.evaluate("methods.filter(x=>x.method==='personal_sign').length===1"))
 ok(page.evaluate("methods.every(x=>['eth_chainId','eth_accounts','eth_requestAccounts','personal_sign'].includes(x.method))"))
 ok(page.get_by_role('button',name='批准记录').is_disabled())
 ok(page.evaluate("localStorage.length===0&&sessionStorage.length===0"))
 page.get_by_text('已核对真实交易凭证及双方关联控制关系').click();expect(page.get_by_role('button',name='批准记录')).to_be_enabled()
 page.get_by_role('button',name='批准记录').click();expect(page.get_by_text('暂无待审核奖励。')).to_be_visible()
 ok(page.evaluate("calls.some(x=>x.op==='review' && x.ownership_checked===true && !Object.hasOwn(x,'amount') && !Object.hasOwn(x,'actor'))"))
 ok(page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
 page.evaluate('change()');ok(page.get_by_role('button',name='刷新审核队列').is_disabled())
 page.evaluate('badChallenge=true;reset()');page.get_by_role('button',name='连接审核钱包').click();expect(page.get_by_role('button',name='签名登录审核')).to_be_enabled()
 page.get_by_role('button',name='签名登录审核').click();expect(page.locator('#host')).to_contain_text('登录消息不符合独立审核范围');ok(page.evaluate("methods.filter(x=>x.method==='personal_sign').length===0"))
 page.evaluate("badChallenge=false;chain='0x1';reset()");page.get_by_role('button',name='连接审核钱包').click();expect(page.locator('#host')).to_contain_text('请切换到独立审核钱包');ok(page.get_by_role('button',name='签名登录审核').is_disabled())
 ok(not outside);b.close()
srv.shutdown()
print('PASS',n,'mobile reviewer UI browser assertions, synthetic only')
