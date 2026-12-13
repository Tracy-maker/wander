const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Use an isolated local server.');
const stations=['Weather','Explore','Events','My Trip','Currency'];
const cells=['0% 0%','50% 0%','100% 0%','0% 100%','50% 100%'];
for(const width of [390,1280])test('the five Quick Start scenes gain distinct neighbours without changing the trail at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce',isMobile:width<700,hasTouch:width<700});
 page.setDefaultTimeout(8000);
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.goto(base+'/help');
 const trail=page.getByRole('region',{name:'The island trail'});
 const nav=trail.getByRole('navigation',{name:'Journey stops'});
 for(let i=0;i<stations.length;i++){
  const imageLoaded=i===0?page.waitForResponse(res=>res.url().endsWith('/guide/island-neighbours.webp')&&res.ok()):null;
  const button=nav.getByRole('button',{name:stations[i],exact:true});
  if(width<700)await button.tap();else await button.click();
  await page.waitForFunction(index=>document.querySelector('.ww-scene-field')?.dataset.scene===String(index+1)&&document.querySelector('.ww-journey-story')?.dataset.phase==='landed',i);
  if(imageLoaded)await imageLoaded;
  const art=trail.locator('.ww-scene-field'),neighbours=art.locator('.ww-scene-neighbours'),girl=art.locator('.ww-scene-traveler-art');
  assert.equal(await neighbours.count(),1);
  assert.equal(await neighbours.getAttribute('aria-hidden'),'true');
  assert.equal(await neighbours.evaluate(e=>getComputedStyle(e).backgroundPosition),cells[i]);
  assert.equal(await neighbours.evaluate(e=>getComputedStyle(e).pointerEvents),'none');
  assert.equal(await girl.getAttribute('src'),'/guide/traveler.png');
  const [a,b]=await Promise.all([art.boundingBox(),neighbours.boundingBox()]);
  assert.ok(a&&b&&b.width>=32&&b.x>=a.x&&b.y>=a.y&&b.x+b.width<=a.x+a.width+1&&b.y+b.height<=a.y+a.height+1);
  assert.equal(await button.getAttribute('aria-current'),'step');
  assert.ok(await trail.getByRole('link',{name:'Show me how',exact:true}).isVisible());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const evidence=process.env.GUIDE_SCENE_SCREENSHOTS;
  if(evidence)await art.screenshot({path:evidence+'/'+width+'-'+(i+1)+'.png'});
 }
});
