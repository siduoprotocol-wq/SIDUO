const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {parseHTML}=require('linkedom');
const html=fs.readFileSync(__dirname+'/admin-review-preview.html','utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
function load(search=''){
 const {window,document}=parseHTML(html);
 vm.runInNewContext(script,{document,URL,location:{href:'https://example.invalid/preview'+search}});
 return {window,document};
}
const {window,document}=load();
assert.equal(document.querySelectorAll('article').length,2);
assert.equal(document.querySelector('#status').textContent,'已显示 2 条示例待复核记录');
assert.match(document.querySelector('article').textContent,/128\.50 USDC/);
assert.equal(document.querySelector('details summary').textContent,'查看 A1027 的交易详情');
assert.match(document.querySelector('details').textContent,/交易哈希/);
document.querySelector('#more').dispatchEvent(new window.Event('click'));
assert.equal(document.querySelectorAll('article').length,3);
assert.equal(document.querySelector('#more').disabled,true);
assert.equal(document.querySelectorAll('button,form').length,1);
const empty=load('?sample=empty').document;
assert.equal(empty.querySelector('#status').textContent,'暂无待复核款项');
assert.equal(empty.querySelector('#more').hidden,true);
assert.match(html,/default-src 'none'/);
assert.doesNotMatch(script,/fetch\(|XMLHttpRequest|ethereum|clipboard/);
console.log('PASS: example rows, receipt details, load more, empty state, no payment actions or network access');
