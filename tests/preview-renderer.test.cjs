/* Run after `npm run build`, with @playwright/test available as test tooling.
 * Uses real Next.js production routes/components, a synthetic Hub HTTP server,
 * and no real bridge keys, company records or production endpoints.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const {createServer} = require('node:http');
const {spawn} = require('node:child_process');
const {createHmac} = require('node:crypto');
const {setTimeout:delay} = require('node:timers/promises');
const {once} = require('node:events');
const {chromium} = require('@playwright/test');

test('real website preview: scoped access, genuine renderer, selection and expiry', {timeout:45000}, async()=>{
  const key='synthetic-local-preview-only';
  const site='http://127.0.0.1:38482';
  let draftReads=0, draftImages=0, publicImages=0;
  const asset='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  let managedPublished=false;
  let pagePublished=true,productPublished=true,releaseReads=0,publishedPageReads=0,releaseAvailable=true;
  let gate=true, articlePublished=false, scheduledAt=new Date(Date.now()-1000).toISOString();
  const doc={v:1,sections:[{id:'intro',type:'text',hidden:false,tone:'light',title:{en:'Preview introduction',ar:'مقدمة المعاينة',zh:'预览简介'},body:{en:'Real website renderer',ar:'معاينة فعلية للموقع',zh:'真实网站渲染'}}],seo:{title:{en:'Home'},description:{en:'Test'}}};
  doc.sections.push({id:'photos',type:'gallery',hidden:false,tone:'light',title:{en:'Photos'},images:[{url:`asset:${asset}`,alt:{en:'Private test photo'}}]});
  const deliveries=[];
  const hub=createServer(async (req,res)=>{
    if(req.url==="/api/website/v1/leads" && req.method==="POST"){
      const chunks=[];req.on("data",x=>chunks.push(x));await once(req,"end");
      deliveries.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      res.setHeader("Content-Type","application/json");
      res.statusCode=deliveries.length===1?503:200;
      res.end(JSON.stringify(deliveries.length===1?{code:"failed"}:{ok:true}));
      return;
    }
    if(req.url.startsWith('/api/website/media?')){
      const params=new URL(req.url,'http://localhost').searchParams;
      assert.equal(params.get('asset'),asset);
      assert.equal(req.headers.authorization,undefined);
      if(params.has('sig')){
        const expected=createHmac('sha256',key).update(`asset-preview-v1:${asset}:${params.get('exp')}`).digest('hex');
        assert.equal(params.get('sig'),expected);draftImages++;
      }else {assert.equal(articlePublished,true);publicImages++;}
      res.setHeader('Content-Type','image/png');res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGP4DwQACfsD/fteaysAAAAASUVORK5CYII=','base64'));return;
    }
    if(req.url.startsWith('/api/website/v1')){
      assert.equal(req.headers.authorization,`Bearer ${key}`);
      res.setHeader('Content-Type','application/json');
      if(req.url.includes('view=release')){releaseReads++;if(!releaseAvailable)res.statusCode=503;res.end(JSON.stringify({token:createHmac('sha256',key).update(JSON.stringify({gate,productPublished,pagePublished,managedPublished})).digest('hex').slice(0,32)}));}
      else if(req.url.includes('view=posts')){
        const article={slug:'test-article',title:{en:'Approved article',ar:'مقال معتمد',zh:'已批准的文章'},excerpt:{en:'Approved summary'},category:'news',author:'Koleex',publishedAt:scheduledAt,version:1,doc};
        const articles=articlePublished&&Date.parse(scheduledAt)<=Date.now()?[article]:[];
        res.end(JSON.stringify({articles,total:articles.length,page:1,pageSize:24}));
      }
      else if(req.url.includes('/pages/home?draft=1')){draftReads++;res.end(JSON.stringify({page:{slug:'home',title:'Home'},doc}));}
      else if(req.url.includes('/products/reviewed-machine')){
        if(!productPublished){res.statusCode=404;res.end('{}');}
        else res.end(JSON.stringify({product:{id:asset,slug:'reviewed-machine',productName:'Reviewed machine',audience:'public',seo:{},
          sections:{classification:{division:null,category:null,subcategory:null},highlights:[],compliance:{},models:[],description:'Approved technical description'},
          preview:{galleryUrls:[],translations:[],schema:null,values:{},knowledge:[],videoUrls:[],manuals:[]}}}));
      }
      else if(req.url.includes('/pages/public-test')){
        publishedPageReads++;
        if(!pagePublished){res.statusCode=404;res.end('{}');}
        else res.end(JSON.stringify({page:{slug:'public-test',title:'Published test page'},doc:{...doc,sections:[{...doc.sections[0],title:{en:'Published release title'}}]}}));
      }
      else if(/\/pages\/(home|about-history|about|solutions)(?:\?|$)/.test(req.url)){
        if(!managedPublished){res.statusCode=404;res.end('{}');}
        else res.end(JSON.stringify({page:{slug:'about-history',path:'/about/history',title:'Reviewed company history'},doc:{...doc,sections:[{...doc.sections[0],title:{en:'Reviewed company history'}}]}}));
      }
      else if(/\/pages(?:\?|$)/.test(req.url))res.end(JSON.stringify({pages:managedPublished?[{slug:'about-history',path:'/about/history',name:'Reviewed company history',title:'Reviewed company history',version:1}]:[]}));
      else if(req.url.includes('/site'))res.end(JSON.stringify({comingSoon:gate,publicBaseUrl:site}));
      else if(req.url.includes('/taxonomy'))res.end('{"divisions":[]}');
      else res.end('{}');
      return;
    }
    res.setHeader('Content-Type','text/html');res.end('<!doctype html><iframe title="Preview" style="width:100%;height:800px;border:0"></iframe><script>window.events=[];addEventListener("message",e=>events.push(e.data))</script>');
  });
  await new Promise(r=>hub.listen(0,'127.0.0.1',r));
  const parent=`http://127.0.0.1:${hub.address().port}`;
  const child=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'start','-p','38482','-H','127.0.0.1'],{
    env:{...process.env,HUB_URL:parent,WEBSITE_BRIDGE_KEY:key,COMING_SOON:'true'},stdio:['ignore','pipe','pipe'],
  });
  let logs='';child.stdout.on('data',x=>logs+=x);child.stderr.on('data',x=>logs+=x);
  let browser;
  function link(lang='en',seconds=600){
    const exp=Math.floor(Date.now()/1000)+seconds;
    const sig=createHmac('sha256',key).update(`preview-v2:home:${exp}:${lang}:${parent}`).digest('hex');
    return `${site}/api/preview?`+new URLSearchParams({slug:'home',lang,parent,exp:String(exp),sig,v:'2'});
  }
  try{
    let started=false;
    for(let i=0;i<100;i++){try{const r=await fetch(site+'/api/preview');if(r.status===401){started=true;break;}}catch{}await delay(100);}
    assert.equal(started,true,logs);
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined});
    const page=await browser.newPage({viewport:{width:1280,height:900}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(parent);
    await page.locator('iframe').evaluate((node,url)=>node.src=url,link());
    const frame=page.frameLocator('iframe');
    await frame.getByRole('heading',{name:'Preview introduction',exact:true}).waitFor();
    await frame.getByText('Real website renderer',{exact:true}).waitFor();
    await frame.getByAltText('Private test photo').scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector('iframe').contentWindow!==null);
    await frame.getByAltText('Private test photo').evaluate(image=>image.decode());
    assert.ok(draftImages>0);
    await frame.getByRole('heading',{name:'Preview introduction',exact:true}).click();
    await page.waitForFunction(()=>window.events.some(e=>e.type==='koleex:preview:select'&&e.section==='intro'));
    assert.equal((await page.context().cookies()).some(c=>c.name==='__prerender_bypass'),false);
    await page.locator('iframe').evaluate((node,url)=>node.src=url,link('ar'));
    await frame.getByRole('heading',{name:'مقدمة المعاينة',exact:true}).waitFor();
    assert.equal(await frame.locator('html').getAttribute('dir'),'rtl');
    const count=draftReads;
    const invalid=new URL(link());invalid.searchParams.set('slug','private');
    assert.equal((await fetch(invalid)).status,401);assert.equal(draftReads,count);
    const scoped=new URL(link());scoped.pathname='/en/preview/private';
    assert.equal((await fetch(scoped)).status,404);assert.equal(draftReads,count);
    const forged=await fetch(site+'/en/about',{headers:{Cookie:'__prerender_bypass=forged'},redirect:'manual'});
    assert.equal(forged.status,307);assert.equal(new URL(forged.headers.get('location')).pathname,'/');
    await page.locator('iframe').evaluate((node,url)=>node.src=url,link('en',3));
    await frame.getByRole('heading',{name:'Preview introduction',exact:true}).waitFor();
    await frame.getByText('Preview expired. Refresh it in Koleex Hub.',{exact:true}).waitFor();
    assert.equal(await frame.getByText('Real website renderer',{exact:true}).count(),0);
    gate=false;
    await page.goto(site+'/en/stories');
    await page.getByText('No articles published yet.',{exact:true}).waitFor();
    assert.equal((await page.locator('body').innerText()).includes('Battery'),false);
    articlePublished=true;scheduledAt=new Date(Date.now()+3600000).toISOString();
    await page.reload();await page.getByText('No articles published yet.',{exact:true}).waitFor();
    scheduledAt=new Date(Date.now()-1000).toISOString();
    await page.reload();await page.getByRole('heading',{name:'Approved article',exact:true}).waitFor();
    await page.getByRole('heading',{name:'Approved article',exact:true}).click();
    await page.getByRole('heading',{name:'Approved article',exact:true}).waitFor();
    await page.getByText('Real website renderer',{exact:true}).waitFor();
    await page.getByAltText('Private test photo').scrollIntoViewIfNeeded();
    await page.getByAltText('Private test photo').evaluate(image=>image.decode());
    assert.ok(publicImages>0);
    articlePublished=false;
    await page.reload();
    assert.equal(await page.getByText('Real website renderer',{exact:true}).count(),0);
    await page.goto(site+'/en/stories');await page.getByText('No articles published yet.',{exact:true}).waitFor();
    for(const path of ['/en','/en/about','/en/about/history','/en/solutions']){
      const response=await fetch(site+path);const html=await response.text();
      assert.doesNotMatch(html,/Healthcare Innovation|Energy Transition|Aerospace/,'Unapproved company claims must not render');
      assert.doesNotMatch(html,/href="\/en\/about\/history"/,'Unpublished managed links must be hidden');
    }
    managedPublished=true;
    const history=await fetch(site+'/en/about/history');assert.equal(history.status,200);assert.match(await history.text(),/Reviewed company history/);
    const sitemap=await fetch(site+'/sitemap.xml');const xml=await sitemap.text();
    assert.match(xml,/\/en\/about\/history/);assert.doesNotMatch(xml,/\/en\/about-history/);
    managedPublished=false;
    assert.doesNotMatch(await (await fetch(site+'/en/about/history')).text(),/Reviewed company history/);
    const beforeRelease=releaseReads;
    const published=await fetch(site+'/en/public-test');
    assert.equal(published.status,200,logs);
    assert.match(await published.text(),/Published release title/);
    assert.ok(releaseReads-beforeRelease<=1,'Release check is deduplicated within the render');
    const cachedReads=publishedPageReads;
    assert.match(await (await fetch(site+'/en/public-test')).text(),/Published release title/);
    assert.equal(publishedPageReads,cachedReads,'The approved document remains in the Data Cache');
    releaseAvailable=false;
    assert.equal((await (await fetch(site+'/en/public-test')).text()).includes('Published release title'),false,'Unavailable release checks fail closed');
    releaseAvailable=true;
    pagePublished=false;
    const removed=await fetch(site+'/en/public-test');
    assert.equal((await removed.text()).includes('Published release title'),false,'Withdrawal must not depend on a revalidation callback');
    const productResponse=await fetch(site+'/en/product/reviewed-machine');
    assert.equal(productResponse.status,200,logs);assert.match(await productResponse.text(),/Approved technical description/);
    productPublished=false;
    const unavailable=await fetch(site+'/en/product/reviewed-machine');
    assert.equal((await unavailable.text()).includes('Approved technical description'),false,'Product withdrawal invalidates its public rendering without callbacks');
    await page.goto(site+"/en/contact");
    await page.locator("#cf-name").fill("Fixture Visitor");
    await page.locator("#cf-email").fill("visitor@example.invalid");
    await page.locator("#cf-message").fill("Test a retry after a lost send response.");
    const send=page.getByRole("button",{name:"Send message",exact:true});
    await page.clock.setFixedTime(new Date(Date.now()+3500));
    await send.click();
    await page.getByText(/Your message could not be sent/).waitFor();
    await send.click();
    await page.getByRole("button",{name:"Send another message",exact:true}).waitFor();
    assert.equal(deliveries.length,2);
    assert.match(deliveries[0].submissionId,/^[0-9a-f-]{36}$/);
    assert.equal(deliveries[0].submissionId,deliveries[1].submissionId,"same intended message retains its key after 502");
    assert.equal(deliveries[1].message,"Test a retry after a lost send response.");
    assert.deepEqual(errors,[]);
    await page.close();
  }catch(error){console.error(error);throw error;}finally{
    if(browser)await browser.close();child.kill('SIGTERM');
    hub.closeAllConnections();await new Promise(r=>hub.close(r));
  }
});
