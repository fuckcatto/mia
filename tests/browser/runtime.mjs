import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { chromium } from 'playwright';
import { verifyLibrary } from '../../src/library.ts';

const root=process.cwd(),catalog=await verifyLibrary(root);
assert.ok(catalog.releases.length,'Catalog must contain at least one real release');
const allowed = new Map([['/catalog/catalog.json','application/json'],['/sdk/index.js','text/javascript']]);
for(const release of catalog.releases) allowed.set('/'+release.files.game.path,'text/html');
const harness='<!doctype html><meta charset=utf-8><title>MIA SDK test</title><div id="games"></div><script type="module">import {mountMia} from "/sdk/index.js"; await mountMia("#games",{catalogUrl:"/catalog/catalog.json",collection:"complete"}); document.body.dataset.ready="true";</script>';
const server=createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://127.0.0.1'),p=url.pathname;
    if(req.method!=='GET'){res.writeHead(405).end();return}
    if(p==='/favicon.ico'){res.writeHead(204).end();return}
    if(p==='/'){res.writeHead(200,{'Content-Type':'text/html'}).end(harness);return}
    if(!allowed.has(p)){res.writeHead(404).end();return}
    const absolute=resolve(root,'.'+p);
    assert.ok(absolute.startsWith(root+sep));
    res.writeHead(200,{'Content-Type':allowed.get(p),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(await readFile(absolute));
  }catch(error){res.writeHead(500).end('Test server error')}
});
await new Promise((yes,no)=>{server.on('error',no);server.listen(0,'127.0.0.1',yes)});
let browser;
const origin='http://127.0.0.1:'+server.address().port;
const scenarios={
  'circuit-relay@1.0.0':async(page)=>{
    await page.getByRole('button',{name:'Restart circuit'}).waitFor();
    assert.equal(await page.locator('#board button').count(),25);
    // The solution is checked through the actual interface, not game internals.
    for(const i of [1,6,7,12,13,18,19]){
      const route=[0,1,6,7,12,13,18,19,24],n=route.indexOf(i);
      for(let count=0;count<(4-(n%3+1))%4;count++)await page.locator('#board button').nth(i).click();
    }
    assert.match(await page.locator('#status').innerText(),/Circuit complete!/);
    await page.getByRole('button',{name:'Next circuit'}).click();
    assert.match(await page.locator('#status').innerText(),/Circuit 2/);
    await page.locator('#board button').nth(1).click();
    assert.match(await page.locator('#status').innerText(),/1 moves/);
    await page.getByRole('button',{name:'Restart circuit'}).click();
    assert.match(await page.locator('#status').innerText(),/0 moves/);
  },
  'orbit-courier@1.0.0':async(page)=>{
    await page.getByRole('button',{name:'Start',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Score 1'));
    await page.getByRole('button',{name:'Switch orbit'}).click();
    assert.match(await page.locator('#status').innerText(),/Outer orbit/);
    await page.getByRole('button',{name:'Restart'}).click();
    assert.match(await page.locator('#status').innerText(),/Score 0 · Inner orbit/);
    assert.equal(await page.locator('canvas').count(),1);
  }
};
try{
  browser=await chromium.launch();
  for(const [device,options] of [['desktop',{viewport:{width:1280,height:720}}],['mobile',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}]]){
    const context=await browser.newContext({...options,serviceWorkers:'block'});
    const errors=[];const unexpected=[];
    await context.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin||url.protocol==='data:')return route.continue();
      unexpected.push(url.origin);return route.abort();
    });
    function observe(page){page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push(r.status()+' '+r.url())});}
    const harnessPage=await context.newPage();observe(harnessPage);
    await harnessPage.goto(origin);await harnessPage.waitForSelector('body[data-ready=true]');
    const links=await harnessPage.locator('#games a').evaluateAll(a=>a.map(l=>l.href));
    assert.equal(links.length,catalog.collections.complete.length,'SDK collection size');
    for(const r of catalog.releases){
      const key=r.id+'@'+r.version;
      assert.ok(scenarios[key],'Missing interactive validation for '+key);
      const url=origin+'/'+r.files.game.path;
      if(catalog.collections.complete.includes(key))assert.ok(links.includes(url),'SDK link missing: '+key);
      const page=await context.newPage();observe(page);
      const response=await page.goto(url,{waitUntil:'load'});
      assert.equal(response.status(),200);assert.ok(await page.title(),'Game title missing');
      await scenarios[key](page);
      const fits=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
      assert.ok(fits,'Horizontal overflow: '+key);
      await page.close();
      console.log('PASS ['+device+'] '+key+' (launch, input, state, layout)');
    }
    await context.close();assert.deepEqual(unexpected,[],'External requests');assert.deepEqual(errors,[],'Browser errors');
  }
  console.log('PASS SDK and '+catalog.releases.length+' releases on desktop/mobile Chromium');
}finally{if(browser)await browser.close();await new Promise(yes=>server.close(yes))}
