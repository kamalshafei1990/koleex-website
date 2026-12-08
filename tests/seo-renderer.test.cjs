/* Real production Next routes, synthetic Hub HTTP only. Run after next build. */
const test=require('node:test'),assert=require('node:assert/strict');
const {createServer}=require('node:http'),{spawn}=require('node:child_process');
const {setTimeout:delay}=require('node:timers/promises');
test('published page and article SEO, images, sitemap, withdrawal and gate on real Next routes',{timeout:60000},async()=>{
 const site='http://127.0.0.1:38487',base='https://approved.koleex.test',key='synthetic-seo-test',asset='91919191-9191-4191-8191-919191919191';
 const text=(en,ar='',zh='')=>({en,ar,zh});
 const doc={v:1,sections:[{id:'intro',type:'text',hidden:false,tone:'light',title:text('Approved content'),body:text('Public body')}],seo:{title:text('Approved title','عنوان معتمد','批准标题'),description:text('Approved description','وصف معتمد','批准描述'),image:{url:`asset:${asset}`,alt:text('Approved photo','صورة معتمدة','批准照片')}}};
 let redirects=[],aiDiscovery=false;
 let release=1,published=structuredClone(doc),draft=structuredClone(doc),pageActive=true,articleActive=true,articleDue=true,comingSoon=false;
 const articleDoc=structuredClone(doc);articleDoc.seo.noIndex=true;
 const hub=createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Content-Type','application/json');
  assert.equal(req.headers.authorization,`Bearer ${key}`);
  const reply=value=>res.end(JSON.stringify(value));
  if(url.searchParams.get('view')==='release')return reply({token:release.toString(16).padStart(32,'0')});
  if(url.searchParams.get('view')==='posts')return reply({articles:articleActive&&articleDue?[{slug:'seo-story',title:articleDoc.seo.title,excerpt:articleDoc.seo.description,noIndex:articleDoc.seo.noIndex,canonicalPath:articleDoc.seo.canonicalPath,category:'news',author:'Koleex',publishedAt:'2026-12-01T00:00:00Z',version:1,...(url.searchParams.has('slug')?{doc:articleDoc}:{})}]:[],total:articleActive&&articleDue?1:0,page:1,pageSize:100});
  if(url.pathname.endsWith('/site'))return reply({comingSoon,publicBaseUrl:base,redirects,aiDiscovery,chrome:{nav:[{id:'about',href:'/about',label:text('Noindex page navigation'),visible:true}],footerGroups:[],social:[]}});
  if(url.pathname.endsWith('/company'))return reply({company:{name:'Koleex',legalName:'Synthetic Company',legalNameZh:'',slogan:'',address:'',tel:'',mobile:'',email:'',web:base,base:'',offices:[]}});
  if(url.pathname.endsWith('/pages/about')){if(!pageActive){res.statusCode=404;return reply({});}return reply({page:{slug:'about',path:'/about',title:'About',version:release},doc:published});}
  if(url.pathname.endsWith('/pages'))return reply({pages:pageActive?[{slug:'about',path:'/about',name:'About',version:release,noIndex:published.seo.noIndex,canonicalPath:published.seo.canonicalPath}]:[]});
  if(url.pathname.endsWith('/taxonomy'))return reply({divisions:[]});
  if(url.pathname.endsWith('/products'))return reply({items:[]});
  return reply({});
 });
 await new Promise(r=>hub.listen(0,'127.0.0.1',r));const hubOrigin='http://127.0.0.1:'+hub.address().port;
 const child=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'start','-p','38487','-H','127.0.0.1'],{env:{...process.env,HUB_URL:hubOrigin,WEBSITE_BRIDGE_KEY:key,COMING_SOON:'false'},stdio:['ignore','pipe','pipe']});
 let logs='';child.stdout.on('data',x=>logs+=x);child.stderr.on('data',x=>logs+=x);
 const read=async(path,headers={})=>{const response=await fetch(site+path,{headers:{'user-agent':'Twitterbot',...headers}});return {response,html:await response.text()};};
 const canonical=html=>[...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(m=>m[1]);
 try{
  let ready=false;for(let i=0;i<150;i++){try{if((await fetch(site+'/api/preview')).status===401){ready=true;break;}}catch{}await delay(100);}assert.ok(ready,logs);
  for(const [lang,title] of [['en','Approved title'],['ar','عنوان معتمد'],['zh','批准标题']]){
   const {response,html}=await read(`/${lang}/about?irrelevant=1`,{'x-koleex-public-path':'/en/private-draft'});
   assert.equal(response.status,200);assert.deepEqual(canonical(html),[`${base}/${lang}/about`]);
   assert.ok(html.includes(title));assert.ok(html.includes('name="robots" content="index, follow"'));
   assert.ok(html.includes(`property="og:image" content="${hubOrigin}/api/website/media?asset=${asset}"`));
   assert.ok(html.includes('name="twitter:card" content="summary_large_image"'));
   assert.ok(!html.includes('sig='));assert.equal(response.headers.get('link')?.includes('rel="canonical"')??false,false);
  }
  let map=(await read('/sitemap.xml')).html;assert.ok(map.includes(`${base}/en/about`));assert.ok(!map.includes('/stories/seo-story'));
  redirects=[{id:'one',from:'/old-page',to:'/about',enabled:true,permanent:false}];
  let redirect=await fetch(site+'/ar/old-page?secret=discard',{redirect:'manual'});
  assert.equal(redirect.status,307);assert.equal(redirect.headers.get('location'),'http://localhost:38487/ar/about');assert.equal(redirect.headers.get('cache-control'),'no-store');
  redirects[0].permanent=true;
  redirect=await fetch(site+'/zh/old-page',{method:'HEAD',redirect:'manual'});assert.equal(redirect.status,308);assert.equal(redirect.headers.get('location'),'http://localhost:38487/zh/about');
  redirect=await fetch(site+'/en/old-page',{method:'POST',body:'private body',redirect:'manual'});assert.ok(![307,308].includes(redirect.status));
  redirects[0].enabled=false;assert.equal((await fetch(site+'/en/old-page',{redirect:'manual'})).status,404);
  redirects=[{id:'one',from:'/about',to:'/contact',enabled:true,permanent:true}];
  assert.ok(!(await read('/sitemap.xml')).html.includes('/en/about'));
  redirects.push({id:'two',from:'/contact',to:'/about',enabled:true,permanent:true});
  assert.equal((await fetch(site+'/en/about',{redirect:'manual'})).status,200);
  redirects=[];
  assert.equal((await read('/llms.txt')).response.status,404);
  aiDiscovery=true;
  let guide=await read('/llms.txt');assert.equal(guide.response.status,200);assert.equal(guide.response.headers.get('cache-control'),'no-store');
  for(const lang of ['en','ar','zh'])assert.ok(guide.html.includes(`${base}/${lang}/about`));
  assert.ok(!guide.html.includes('seo-story'));assert.ok(!guide.html.includes(key));assert.ok(!guide.html.includes('draft'));
  redirects=[{id:'one',from:'/about',to:'/contact',enabled:true,permanent:false}];
  assert.ok(!(await read('/llms.txt')).html.includes('/en/about'));redirects=[];
  aiDiscovery='true';assert.equal((await read('/llms.txt')).response.status,404);aiDiscovery=true;
  // A changed draft is not returned by the public Hub fixture and cannot change metadata.
  draft.seo.noIndex=true;draft.seo.canonicalPath='/contact';draft.seo.title.en='Private draft title';
  let page=await read('/en/about');assert.ok(page.html.includes('Approved title'));assert.ok(!page.html.includes('Private draft title'));
  assert.ok(page.html.includes('name="robots" content="index, follow"'));
  // Simulate an approved release; both cached document and sitemap must refresh.
  published=structuredClone(draft);published.seo.title.en='New approved title';release++;
  page=await read('/en/about');assert.equal(page.response.status,200);
  assert.ok(page.html.includes('New approved title'));assert.ok(page.html.includes('name="robots" content="noindex, follow"'));
  assert.deepEqual(canonical(page.html),[`${base}/en/contact`]);
  assert.ok(!page.html.includes('hrefLang='));assert.ok(!page.html.includes('hreflang='));
  assert.ok(page.html.includes('Noindex page navigation'));
  map=(await read('/sitemap.xml')).html;assert.ok(!map.includes('/en/about'));assert.ok(map.includes('/en/contact'));
  let article=await read('/ar/stories/seo-story');assert.equal(article.response.status,200);assert.ok(article.html.includes('name="robots" content="noindex, follow"'));
  assert.deepEqual(canonical(article.html),[`${base}/ar/stories/seo-story`]);assert.ok(article.html.includes('property="og:image"'));
  assert.ok(!(await read('/llms.txt')).html.includes('/en/about'));
  articleDoc.seo.noIndex=false;articleDoc.seo.canonicalPath='/about';
  article=await read('/en/stories/seo-story');assert.deepEqual(canonical(article.html),[`${base}/en/about`]);assert.ok(!(await read('/sitemap.xml')).html.includes('/stories/seo-story'));
  delete articleDoc.seo.canonicalPath;assert.ok((await read('/sitemap.xml')).html.includes('/stories/seo-story'));
  articleDue=false;assert.equal((await read('/en/stories/seo-story')).response.status,404);assert.ok(!(await read('/sitemap.xml')).html.includes('/stories/seo-story'));
  articleDue=true;articleActive=false;pageActive=false;release++;
  assert.equal((await read('/en/about')).response.status,404);assert.equal((await read('/en/stories/seo-story')).response.status,404);
  assert.ok(!(await read('/llms.txt')).html.includes('/en/about'));
  comingSoon=true;
  assert.equal((await read('/llms.txt')).response.status,404);
  const gate=await read('/',{'x-koleex-public-path':'/en/about'});assert.equal(gate.response.status,200);
  assert.equal(gate.response.headers.get('x-robots-tag'),'noindex, nofollow');assert.deepEqual(canonical(gate.html),[]);
  assert.ok(!(await read('/sitemap.xml')).html.includes('<url>'));
  const preview=await read('/en/preview/about',{'x-koleex-public-path':'/en/contact'});assert.equal(preview.response.status,404);assert.deepEqual(canonical(preview.html),[]);
 }catch(error){error.message+='\n'+logs;throw error;}finally{child.kill('SIGTERM');hub.closeAllConnections();await new Promise(r=>hub.close(r));}
});
