const test=require('node:test'),assert=require('node:assert/strict');
const {createServer}=require('node:http'),{spawn}=require('node:child_process');
const {setTimeout:delay}=require('node:timers/promises');
const {chromium}=require('@playwright/test');
test('actual public desktop/mobile chrome follows localization, visibility and current release', {timeout:60000},async()=>{
 const site='http://127.0.0.1:38486',asset='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const link=(id,href,en,ar='',visible=true)=>({id,href,label:{en,ar,zh:''},visible});
 let release=1, publicBase=site.replace("http:","https:"), comingSoon=false;
 let chrome={logoUrl:`asset:${asset}`,tagline:{en:'Approved tagline',ar:'شعار معتمد'},footerNote:{en:'Approved footer',ar:'تذييل معتمد'},
 nav:[link('machines','/products','Machine range','الماكينات'),link('contact','/contact','Speak to us','تواصل معانا'),link('hidden','/catalogs','Hidden catalog','',false),link('draft',site.replace('http:','https:')+'/draft','Private draft')],
 footerGroups:[{id:'company',label:{en:'Explore Koleex',ar:'اكتشف كوليكس'},links:[link('about','/about','Our company','شركتنا'),link('unpublished','/unpublished','Unpublished footer')]}],
 social:[{id:'youtube',network:'youtube',url:'https://www.youtube.com',visible:true},{id:'unsafe',network:'unsafe',url:'javascript:alert(1)',visible:true}]};
 const hub=createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Content-Type','application/json');
  if(url.pathname==='/api/website/media'){res.setHeader('Content-Type','image/png');res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGP4DwQACfsD/fteaysAAAAASUVORK5CYII=','base64'));return;}
  if(url.searchParams.get('view')==='release')res.end(JSON.stringify({token:release.toString(16).padStart(32,'0')}));
  else if(url.pathname.endsWith('/site'))res.end(JSON.stringify({comingSoon,publicBaseUrl:publicBase,chrome}));
  else if(url.pathname.endsWith('/company'))res.end(JSON.stringify({company:{name:'Approved Koleex',legalName:'Approved Company',legalNameZh:'',slogan:'Approved slogan',address:'Synthetic address',tel:'+00000000',mobile:'+00000000',email:'test@example.test',web:publicBase,base:'Synthetic base',offices:[],brandEstablished:'2012',originsFrom:'1940'}}));
  else if(url.pathname.endsWith('/taxonomy'))res.end('{"divisions":[]}');
  else if(url.searchParams.get('view')==='posts')res.end('{"articles":[],"total":0,"page":1,"pageSize":100}');
  else if(url.pathname.endsWith('/products'))res.end('{"items":[]}');
  else if(url.pathname.endsWith('/pages'))res.end(JSON.stringify({pages:[{slug:'about',path:'/about',name:'About',version:1}]}));
  else res.end('{}');
 });
 await new Promise(r=>hub.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+hub.address().port;
 const child=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'start','-p','38486','-H','127.0.0.1'],{env:{...process.env,HUB_URL:origin,WEBSITE_BRIDGE_KEY:'synthetic',COMING_SOON:'false'},stdio:['ignore','pipe','pipe']});
 let logs='';child.stdout.on('data',x=>logs+=x);child.stderr.on('data',x=>logs+=x);let browser;
 try{
  let ready=false;for(let i=0;i<150;i++){try{if((await fetch(site+'/api/preview')).status===401){ready=true;break;}}catch{}await delay(100);}assert.ok(ready,logs);
  const initial=await fetch(site+'/en/contact');
  assert.equal(initial.headers.get('link')?.includes('rel="canonical"') ?? false,false);
  const html=await initial.text();
  assert.ok(html.includes(`<link rel="canonical" href="${publicBase}/en/contact"`));
  for(const text of ['Machine range','Speak to us','Explore Koleex','Approved tagline','Approved footer'])assert.ok(html.includes(text),text);
  assert.ok(html.includes('/api/website/media?asset='+asset));
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:1280,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(site+'/en/contact');
  await page.locator('header').getByRole('button',{name:'Machine range',exact:true}).waitFor();
  assert.equal(await page.locator('header').getByText('Private draft',{exact:true}).count(),0);
  assert.equal(await page.locator('footer').getByText('Unpublished footer',{exact:true}).count(),0);
  assert.equal(await page.locator('footer a[href^="javascript:"]').count(),0);
  await page.setViewportSize({width:390,height:844});await page.goto(site+'/ar/contact');
  await page.locator('header').getByRole('button',{name:'القائمة',exact:true}).click();
  await page.getByRole('button',{name:'الماكينات',exact:true}).last().waitFor({state:'visible'});
  await page.locator('footer').getByText('شركتنا',{exact:true}).waitFor();
  chrome={...chrome,nav:[],footerGroups:[],social:[],logoUrl:null,tagline:{en:'New release'},footerNote:{en:'Updated footer'}};release++;
  await page.goto(site+'/en/contact');
  assert.equal(await page.locator('header').getByRole('button',{name:'Machine range',exact:true}).count(),0);
  assert.equal(await page.locator('footer').getByText('Explore Koleex',{exact:true}).count(),0);
  assert.equal(await page.locator('header img').count(),0);
  await page.locator('footer').getByText('New release',{exact:true}).waitFor();assert.deepEqual(errors,[]);
  publicBase='https://approved.koleex.test';release++;
  const changed=await fetch(site+'/ar/contact');
  assert.equal(changed.headers.get('link')?.includes('rel="canonical"') ?? false,false);
  const changedHtml=await changed.text();assert.ok(changedHtml.includes('"url":"https://approved.koleex.test"'));
  assert.ok(changedHtml.includes('<link rel="canonical" href="https://approved.koleex.test/ar/contact"'));
  assert.ok(changedHtml.includes('"logo":"https://approved.koleex.test/logo-black.png"'));
  const robots=await(await fetch(site+'/robots.txt')).text();assert.ok(robots.includes('Sitemap: https://approved.koleex.test/sitemap.xml'));assert.ok(robots.includes('Disallow: /ar/preview/'));
  const sitemap=await(await fetch(site+'/sitemap.xml')).text();assert.ok(sitemap.includes('https://approved.koleex.test/en/contact'));assert.ok(!sitemap.includes('localhost:3000'));
  comingSoon=true;
  const gatedRobots=await(await fetch(site+'/robots.txt')).text();assert.ok(gatedRobots.includes('Disallow: /'));assert.ok(!gatedRobots.includes('Sitemap:'));
  const gatedMap=await(await fetch(site+'/sitemap.xml')).text();assert.ok(!gatedMap.includes('<url>'));
  const gate=await fetch(site+'/en/contact',{redirect:'manual'});assert.equal(gate.status,307);
  assert.ok(!gate.headers.get('link'));

 }catch(error){error.message += "\n"+logs;throw error;}finally{if(browser)await browser.close();child.kill('SIGTERM');hub.closeAllConnections();await new Promise(r=>hub.close(r));}
});
