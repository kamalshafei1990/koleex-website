const test = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const ts = require('typescript');
const fs = require('node:fs');
const vm = require('node:vm');
const key = 'synthetic-preview-key';
const now = 1_800_000_000_000;
const result = {exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/preview-ticket.ts','utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText,{module:result,exports:result.exports,require,URL,URLSearchParams,Buffer,process:{env:{WEBSITE_BRIDGE_KEY:key}}});
const verify = result.exports.verifyPreviewTicket;
function ticket(values={}) {
  const p={slug:'home',lang:'ar',parent:'https://hub.test',exp:String(now/1000+600),v:'2',...values};
  const scope=p.kind==='post'?`post/${p.slug}`:p.slug;
  const sig=createHmac('sha256',key).update(`preview-v2:${scope}:${p.exp}:${p.lang}:${p.parent}`).digest('hex');
  return new URLSearchParams({...p,sig});
}
test('valid ticket grants only its page, language, parent and finite lifetime',()=>{
  const t=verify(ticket(),now);assert.equal(t.slug,'home');assert.equal(t.lang,'ar');assert.equal(t.parent,'https://hub.test');
  assert.equal(verify(ticket(),now+600000),null);
  assert.equal(verify(ticket({exp:String(now/1000+9999)}),now),null);
});
test('tampering any signed scope or signature fails',()=>{
  for(const [field,value] of [['slug','private'],['kind','post'],['lang','en'],['parent','https://attacker.test'],['exp',String(now/1000+601)],['sig','a'.repeat(64)]]){
    const q=ticket();q.set(field,value);assert.equal(verify(q,now),null,field);
  }
});
test('legacy, malformed and non-origin parent tickets fail even with a matching HMAC',()=>{
  for(const bad of [{v:'1'},{slug:'../internal'},{parent:'https://hub.test/path'},{parent:'https://user:password@hub.test'},
    {parent:'http://remote.test'},{parent:'null'},{exp:'NaN'},{lang:'ar/path'}]) assert.equal(verify(ticket(bad),now),null);
  assert.ok(verify(ticket({parent:''}),now));
  assert.equal(verify(ticket({kind:'post'}),now).kind,'post');
  const post=ticket({kind:'post'});post.delete('kind');assert.equal(verify(post,now),null);
});
