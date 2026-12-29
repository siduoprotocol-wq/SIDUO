import json,sys,gzip,base64,io,subprocess
from pathlib import Path
from lxml import html
from xml.etree import ElementTree as ET
from PIL import Image
repo=Path(__file__).resolve().parent.parent
baseline="192547d7b4f6ee2699244a45185b30d5581cecf2"
f={"index":(repo/"index.html").read_text(encoding="utf-8"),"zh":(repo/"zh/index.html").read_text(encoding="utf-8"),"registration":(repo/"register.html").read_text(encoding="utf-8"),"oldRegistration":subprocess.check_output(["git","show",baseline+":register.html"],cwd=repo,text=True),"robots":(repo/"robots.txt").read_text(encoding="utf-8"),"sitemap":(repo/"sitemap.xml").read_text(encoding="utf-8"),"image":base64.b64encode((repo/"assets/siduo-social-card.png").read_bytes()).decode()}
checks=[]
def ck(c,label):
 assert c,label
 checks.append(label)
for k in ('index','zh'):
 s=f[k];p=html.fromstring(s);ids=p.xpath('//*[@id]/@id');hrefs=p.xpath('//a/@href')
 ck(len(ids)==len(set(ids)),k+' IDs unique')
 ck(len(p.xpath('//h1'))==1,k+' one heading')
 ck(p.xpath('//html/@lang')==(['en'] if k=='index' else ['zh-CN']),k+' document language')
 ck(p.xpath('//link[@rel="canonical"]/@href')==['https://siduoprotocol.com/'+('' if k=='index' else 'zh/')],k+' canonical')
 ck(set(p.xpath('//link[@rel="alternate"]/@hreflang'))=={'en','zh-CN','x-default'},k+' hreflang')
 ck(len(p.xpath('//meta[@property="og:image"]/@content'))==1 and len(p.xpath('//meta[@name="twitter:image"]/@content'))==1,k+' social metadata')
 ck(all(not h.startswith('#') or h[1:] in ids for h in hrefs),k+' internal fragments resolve')
 ck(not p.xpath('//script[@src] | //img | //iframe'),k+' no blocking external scripts/images')
 ck(len(p.xpath('//details[@class="mobile-menu"]/nav/a'))>=5,k+' mobile nav')
 ck('/portal/member/' in hrefs and '/portal/shop/' in hrefs,k+' direct member/store')
 ck('mailto:siduoprotocol@gmail.com' in hrefs,k+' confirmed email')
 social=['https://t.me/SIDUO_Official','https://www.tiktok.com/@yenjie07/video/7724722151546211606','https://www.youtube.com/@SIDUOProtocol','https://www.facebook.com/profile.php?id=61598078197668']
 anchors=p.xpath('//*[@id="community"]//a')
 ck([a.get('href') for a in anchors]==social,k+' exact four verified social destinations')
 ck(all(a.get('target')=='_blank' and {'noopener','noreferrer'}<=set(a.get('rel','').split()) for a in anchors),k+' external social links protected')
 organization=json.loads(p.xpath('//script[@type="application/ld+json"]')[0].text)['@graph'][0]
 ck(organization['sameAs']==[social[0],social[2],social[3]],k+' official organization profile metadata')
 ck(not any('instagram.com' in h or 'x.com/' in h or 'twitter.com/' in h for h in hrefs),k+' no unrelated social destinations')
 ck(not any('admin' in h or '#invite=' in h or 'handoff=' in h for h in hrefs),k+' no admin/raw invitation link')
 ck('USDT' in s and 'USDC' in s and 'SO' in s,k+' scope')
 ck('收益承诺' in s if k=='zh' else 'promise of returns' in s,k+' risk footer')
 print(k, 'bytes',len(s.encode()),'gzip',len(gzip.compress(s.encode())))
r=html.fromstring(f['registration']);old=html.fromstring(f['oldRegistration'])
ck(old.xpath('//script[@src]/@src')==r.xpath('//script[@src]/@src'),'registration original script refs untouched')
for element in ('reg-wallet-apps','walletPicker','connectBtn','inviteCode','wallet','turnstileWidget','registerBtn','status','reg-wallet-form','reg-wallet-note','reg-wallet-retry'):
 a=old.xpath('//*[@id="'+element+'"]')[0];b=r.xpath('//*[@id="'+element+'"]')[0]
 ck(a.attrib==b.attrib,'unchanged attrs '+element)
ck(r.xpath('//*[@id="inviteCode" and @readonly and @disabled]'),'initial invite lock')
ck(r.xpath('//*[@id="connectBtn" and @disabled]') and r.xpath('//*[@id="registerBtn" and @disabled]'),'initial disabled wallet actions')
ck(r.xpath('//meta[@name="robots"]/@content')==['noindex,follow'],'registration noindex')
ck(len(r.xpath('//*[@id="inviteHelp"]//a'))==2,'official contact')
ck(len(set(r.xpath('//*[@id]/@id')))==len(r.xpath('//*[@id]/@id')),'register IDs unique')
ck(r.xpath('//meta[@name="referrer"]/@content')==['no-referrer'],'invite referrer retained')
ck(set(r.xpath('//a[@data-open-wallet]/@data-open-wallet'))==set(old.xpath('//a[@data-open-wallet]/@data-open-wallet')),'existing wallet targets retained')
ck('no investment offer' in f['registration'].lower() and '不会授权转账' in f['registration'],'risk language')
ck(all(a.get('data-zh') is not None for a in r.xpath('//*[@data-en]')),'translation pairs')
for script in r.xpath('//script[not(@src)]'):
 q=script.text or '';ck('fetch(' not in q and 'localStorage' not in q and '.request(' not in q and '.submit(' not in q,'new script presentation only')
print('registration bytes',len(f['registration'].encode()),'gzip',len(gzip.compress(f['registration'].encode())))
ns={'s':'http://www.sitemaps.org/schemas/sitemap/0.9'};root=ET.fromstring(f['sitemap'])
ck([x.text for x in root.findall('s:url/s:loc',ns)]==['https://siduoprotocol.com/','https://siduoprotocol.com/zh/','https://siduoprotocol.com/transparency/'],'sitemap routes')
ck('Disallow: /portal/' in f['robots'] and 'Sitemap: https://siduoprotocol.com/sitemap.xml' in f['robots'],'robots')
im=Image.open(io.BytesIO(base64.b64decode(f['image'])))
ck(im.size==(1200,630) and im.format=='PNG','OG dimensions')
print('PASSED',len(checks),'assertions');print('\n'.join(checks))