const {test}=require('node:test'), assert=require('node:assert/strict'),{chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Use an isolated local server.');
for(const width of [320,390,1280])test('Weather opens Pip via one clear button without sending a prompt at '+width,async t=>{
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<600,isMobile:width<600});
 let requests=0;
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_ok,fail){fail({code:1});}}}));
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.pathname==='/api/travel-agent'){requests++;return r.abort();}
  return url.origin===new URL(base).origin?r.continue():r.abort();
 });
 await page.goto(base+'/weather');
 const card=page.getByRole('region',{name:'Travel tips for your day'});
 const btn=card.getByRole('button',{name:'Ask Pip for travel advice',exact:true});
 await btn.waitFor();
 assert.equal(await card.getByRole('button',{name:'Open Pip',exact:true}).count(),0);
 assert.equal(await card.getByRole('button',{name:'What should I pack today?'}).count(),1);
 const bounds=await btn.boundingBox(),cardSize=await card.boundingBox();
 assert.ok(bounds.height>=44);
 const promptBottom=await card.locator('.ww-chips').evaluate(el=>el.getBoundingClientRect().bottom);
 assert.ok(bounds.y-promptBottom>=14);
 const styles=await btn.evaluate(el=>{const css=getComputedStyle(el); return {background:css.backgroundColor,weight:css.fontWeight};});
 assert.equal(styles.background,'rgb(237, 244, 239)');
 assert.equal(styles.weight,'600');
 if(width<600)assert.ok(bounds.width>cardSize.width-65);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(width<600)await btn.tap();
 else {await btn.focus();await page.keyboard.press('Enter');}
 await page.getByRole('complementary',{name:'Pip travel assistant'}).waitFor();
 assert.equal(requests,0);
});
