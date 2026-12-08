const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, deps={}) {
 const result={exports:{}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,
 {module:result,exports:result.exports,URL,require:id=>{if(id in deps)return deps[id];throw new Error(id);}});
 return result.exports;
}
const chrome=load('src/lib/site-chrome.ts',{'@/i18n/config':{isLang:s=>['en','ar','zh'].includes(s)}});
const row=(id,href,en,ar='',visible=true)=>({id,href,label:{en,ar,zh:''},visible});
test('managed labels preserve ordering, locale fallback and explicit empty menus',()=>{
 const rows=[row('contact','/contact','Talk','تواصل'),row('machines','/products','Machines'),row('hidden','/catalogs','Hidden','',false)];
 const nav=chrome.visibleChromeNavigation(rows,[], 'ar',[]);
 assert.equal(nav[0].label,'تواصل');assert.equal(nav[1].label,'Machines');assert.equal(nav[1].id,'machines');
 assert.equal(chrome.visibleChromeNavigation([], [{href:'/products',label:'Products'}],'en',[]).length,0);
 assert.equal(chrome.visibleChromeNavigation(undefined,[{href:'/products',label:'Products'}],'en',[]).length,1);
});
test('unsafe legacy links and unpublished paths are excluded including absolute internal destinations',()=>{
 const invalid=['javascript:alert(1)','//evil.test','/\\evil.test','/%2f/evil','/%ff','/%2e%2e/internal','https://user:secret@evil.test','/about/draft','https://public.test/about/draft'];
 const rows=invalid.map((href,i)=>row('bad'+i,href,'bad'));
 rows.push(row('ok','https://public.test/about#team','About'),row('external','https://example.com','Partner'),row('local','/ar/about','About Arabic'));
 const nav=chrome.visibleChromeNavigation(rows,[],'en',['/about'],'https://public.test');
 assert.equal(nav.length,3);assert.equal(nav[0].href,'/about#team');assert.equal(nav[1].href,'https://example.com');
});
test('logo references resolve through the access-checked public proxy without a preview grant',()=>{
 const api=load('src/lib/asset-links.ts',{'node:crypto':require('node:crypto')});
 const result=api.resolveAssetLinks({logoUrl:'asset:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'},'https://hub.test','never-public');
 assert.equal(result.logoUrl,'https://hub.test/api/website/media?asset=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
 assert.ok(!result.logoUrl.includes('sig'));
});
