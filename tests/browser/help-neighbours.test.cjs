const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Use an isolated local server.');
const stations=['Weather','Explore','Events','My Trip','Currency'];
const cells=['0% 0%','50% 0%','100% 0%','0% 100%','50% 100%'];
const extraCounts=[2,3,8,2,2];
for(const width of [320,390,1280])test('the five Quick Start scenes gain distinct neighbours without changing the trail at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce',isMobile:width<700,hasTouch:width<700});
 page.setDefaultTimeout(8000);
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.goto(base+'/help');
 const trail=page.getByRole('region',{name:'The island trail'});
 const nav=trail.getByRole('navigation',{name:'Journey stops'});
 for(let i=0;i<stations.length;i++){
  const imagesLoaded=i===0?['island-neighbours.webp','island-townspeople.webp'].map(asset=>page.waitForResponse(res=>res.url().endsWith('/guide/'+asset)&&res.ok())):[];
  const button=nav.getByRole('button',{name:stations[i],exact:true});
  if(width<700)await button.tap();else await button.click();
  await page.waitForFunction(index=>document.querySelector('.ww-scene-field')?.dataset.scene===String(index+1)&&document.querySelector('.ww-journey-story')?.dataset.phase==='landed',i);
  await Promise.all(imagesLoaded);
  const art=trail.locator('.ww-scene-field'),neighbours=art.locator('.ww-scene-neighbours'),girl=art.locator('.ww-scene-traveler-art');
  assert.equal(await neighbours.count(),1);
  assert.equal(await art.locator('.ww-scene-people').getAttribute('aria-hidden'),'true');
  const extras=art.locator('.ww-scene-person');
  assert.equal(await extras.count(),extraCounts[i]);
  assert.equal(await neighbours.evaluate(e=>getComputedStyle(e).backgroundPosition),cells[i]);
  assert.equal(await neighbours.evaluate(e=>getComputedStyle(e).pointerEvents),'none');
  assert.equal(await girl.getAttribute('src'),'/guide/traveler.png');
  const [a,b]=await Promise.all([art.boundingBox(),neighbours.boundingBox()]);
  assert.ok(a&&b&&b.width>=32&&b.x>=a.x&&b.y>=a.y&&b.x+b.width<=a.x+a.width+1&&b.y+b.height<=a.y+a.height+1);
  const sizes=await extras.evaluateAll(nodes=>nodes.map(node=>{
   const e=node.getBoundingClientRect(),f=node.closest('.ww-scene-field').getBoundingClientRect();
   return {width:e.width,inside:e.top>=f.top&&e.left>=f.left&&e.right<=f.right&&e.bottom<=f.bottom,feet:e.bottom-f.top,pointer:getComputedStyle(node).pointerEvents};
  }));
  assert.ok(sizes.every(s=>s.inside&&s.pointer==='none'));
  if(i===2){
   const ordered=sizes.toSorted((a,b)=>a.feet-b.feet);
   assert.ok(ordered.at(-1).width>ordered[0].width*2,'foreground festival visitors are larger than distant ones');
  }
  assert.equal(await button.getAttribute('aria-current'),'step');
  assert.ok(await trail.getByRole('link',{name:'Show me how',exact:true}).isVisible());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await art.locator('.ww-scene-atlas,.ww-scene-single').evaluate(async img=>{await img.decode();});
  const evidence=process.env.GUIDE_SCENE_SCREENSHOTS;
  if(evidence){await art.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await art.screenshot({path:evidence+'/'+width+'-'+(i+1)+'.png'});}
 }
});
