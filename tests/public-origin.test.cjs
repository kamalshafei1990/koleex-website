const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function load(file,deps={},context={}) {
 const result={exports:{}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,
 {module:result,exports:result.exports,URL,AbortSignal,Response,process:{env:{}},require:id=>{if(id in deps)return deps[id];throw new Error(id);},...context});return result.exports;
}
const origin=load('src/lib/public-origin.ts');
const config=load('src/i18n/config.ts',{'@/data/regions':load('src/data/regions.ts'),'@/lib/public-origin':origin});
const seo=load('src/lib/seo.ts',{'@/i18n/config':config,'@/types/page-doc':load('src/types/page-doc.ts')});
test('public origin rejects paths, credentials, unsafe schemes and header characters',()=>{
 for(const v of [undefined,'','javascript:x','http://public.test','https://user:secret@public.test','https://public.test/private','https://public.test/?draft=1','https://public.test/#draft','//evil.test','https://public.test\\evil','https://public.test\n'])assert.equal(origin.publicOrigin(v),null,String(v));
 assert.equal(origin.publicOrigin('https://new.koleexgroup.com/'),'https://new.koleexgroup.com');
 assert.equal(origin.publicOrigin('http://127.0.0.1:3000'),'http://127.0.0.1:3000');
});
function state(fetch,env={}){return load('src/lib/coming-soon.ts',{'@/i18n/config':{siteUrl:()=> 'https://fallback.test'},'./public-origin':origin,'./redirects':load('src/lib/redirects.ts',{'./seo':seo})},{fetch,process:{env:{WEBSITE_BRIDGE_KEY:'synthetic',HUB_URL:'https://hub.test',...env}}});}
test('site state gets gate and canonical origin from one fresh nonredirected Hub response',async()=>{
 let gate=false,base='https://approved.test',calls=[];
 const api=state(async(url,options)=>{calls.push({url,options});return Response.json({comingSoon:gate,publicBaseUrl:base,privateField:'not-returned'});});
 assert.equal(JSON.stringify(await api.resolvePublicSiteState()),JSON.stringify({comingSoon:false,publicBaseUrl:'https://approved.test'}));
 gate=true;base='https://updated.test';assert.equal((await api.resolvePublicSiteState()).publicBaseUrl,base);assert.equal(await api.resolveComingSoon(),true);
 assert.equal(calls.length,3);assert.equal(calls[0].options.redirect,'manual');assert.equal(calls[0].options.cache,'no-store');
});
test('invalid configured origin falls back without changing the authoritative gate',async()=>{
 const api=state(async()=>Response.json({comingSoon:false,publicBaseUrl:'https://user:password@evil.test'}));
 const result=await api.resolvePublicSiteState();assert.equal(result.comingSoon,false);assert.equal(result.publicBaseUrl,'https://fallback.test');
});
test('redirect, invalid payload and connection failure stay closed unless emergency opening is explicit',async()=>{
 for(const f of [async()=>new Response('',{status:307,headers:{location:'https://evil.test'}}),async()=>Response.json({comingSoon:'false'}),async()=>{throw new Error('network');}]) {
  assert.equal((await state(f).resolvePublicSiteState()).comingSoon,true);
  assert.equal((await state(f,{COMING_SOON:'false'}).resolvePublicSiteState()).comingSoon,false);
 }
 let calls=0;const value=await state(async()=>{calls++;},{WEBSITE_BRIDGE_KEY:''}).resolvePublicSiteState();assert.equal(calls,0);assert.equal(value.comingSoon,true);
});
test('crawler files use managed origin and return no sitemap URLs while Coming Soon is enabled',async()=>{
 let gate=false;
 const deps={'@/i18n/config':{LANGS:['en','ar','zh'],CONTENT_LANGS:['en','ar','zh']},'@/lib/coming-soon':{resolvePublicSiteState:async()=>({comingSoon:gate,publicBaseUrl:'https://approved.test'})},'@/lib/hub':{hubTaxonomy:async()=>[],hubProducts:async()=>({items:[]}),hubArticleList:async()=>({articles:[],pageSize:100,total:0}),hubPages:async()=>[{slug:'home',path:'/',version:1},{slug:'draft',version:0}]}};
 deps['@/lib/seo']=seo;
 const robots=load('src/app/robots.ts',deps).default,sitemap=load('src/app/sitemap.ts',deps).default;
 assert.equal((await robots()).sitemap,'https://approved.test/sitemap.xml');assert.ok((await robots()).rules[0].disallow.includes('/ar/preview/'));
 const rows=await sitemap();assert.ok(rows.every(r=>r.url.startsWith('https://approved.test/')));assert.ok(rows.some(r=>r.url==='https://approved.test/en'));assert.ok(!rows.some(r=>r.url.includes('draft')));
 gate=true;assert.equal((await sitemap()).length,0);assert.equal((await robots()).rules[0].disallow,'/');assert.equal((await robots()).sitemap,undefined);
});
