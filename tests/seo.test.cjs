const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function load(file,deps={}){const out={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:out,exports:out.exports,URL,process:{env:{}},require:id=>{if(id in deps)return deps[id];throw new Error(id);}});return out.exports;}
const config=load('src/i18n/config.ts',{'@/data/regions':load('src/data/regions.ts'),'@/lib/public-origin':load('src/lib/public-origin.ts')});
const seo=load('src/lib/seo.ts',{'@/i18n/config':config,'@/types/page-doc':load('src/types/page-doc.ts')});
test('canonical paths reject every locale, private route and external/query/fragment destination',()=>{
 for(const path of [...config.LANGS.map(l=>`/${l}/about`),'https://evil.test','//evil.test','/api/leads','/preview/home','/coming-soon','/search','/choose-region','/%2e%2e/secret','/about?draft=1','/about#team','/about\\evil','/About','/'+'a'.repeat(201)])assert.equal(seo.validCanonicalPath(path),false,path);
 for(const path of ['/','/about','/about/history','/product/model-123'])assert.equal(seo.validCanonicalPath(path),true,path);
});
test('localized document metadata uses approved image, noindex and same-site canonical override',()=>{
 const doc={seo:{title:{en:'Approved',ar:'معتمد'},description:{en:'Summary',ar:'الوصف'},noIndex:true,canonicalPath:'/about',image:{url:'https://hub.test/api/website/media?asset=approved',alt:{en:'Machine',ar:'ماكينة'}}}};
 const value=seo.documentMetadata(doc,'/duplicate','ar','https://approved.test');
 assert.equal(value.title,'معتمد');assert.equal(value.robots.index,false);assert.equal(value.robots.follow,true);
 assert.equal(value.alternates.canonical,'https://approved.test/ar/about');assert.equal(value.alternates.languages,undefined);
 assert.equal(value.openGraph.images[0].alt,'ماكينة');assert.equal(value.twitter.card,'summary_large_image');
 const fallback=seo.documentMetadata({seo:{title:{en:'English'},description:{en:''},canonicalPath:'//evil.test'}},'/about','ta','https://approved.test');
 assert.equal(fallback.alternates.canonical,'https://approved.test/en/about');assert.equal(fallback.robots.index,true);
 assert.deepEqual(Object.keys(fallback.alternates.languages),['en','ar','zh','x-default']);assert.equal(fallback.twitter.card,'summary');
});
test('request metadata omits private/invalid paths and sitemap excludes only noindex and duplicate publications',()=>{
 for(const value of [null,'/preview/home','/en/preview/home','/en/search','/en/coming-soon','/en/about?draft=1','https://evil.test'])assert.equal(seo.requestAlternates(value,'https://approved.test'),undefined);
 assert.equal(seo.requestAlternates('/zh/about/history','https://approved.test').canonical,'https://approved.test/zh/about/history');
 assert.equal(seo.requestAlternates('/ar','https://approved.test').canonical,'https://approved.test/ar');
 assert.equal(seo.includeInSitemap({noIndex:true},'/about'),false);
 assert.equal(seo.includeInSitemap({canonicalPath:'/about'},'/duplicate'),false);
 assert.equal(seo.includeInSitemap({canonicalPath:'/about'},'/about'),true);
 assert.equal(seo.includeInSitemap({canonicalPath:'https://evil.test'},'/about'),true);
});
