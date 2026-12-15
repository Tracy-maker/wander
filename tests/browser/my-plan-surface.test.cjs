const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Use a local server.');
for(const width of [390,1280])test('My Plan map stays usable and stable at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width,height:840},reducedMotion:'reduce'});
 await p.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await p.goto(base+'/trip/pip/preview');
 const map=p.getByRole('region',{name:"Map of this day's confirmed stops"});
 const surface=map.locator('.ww-myplan-map-surface');
 const initial=await surface.boundingBox();
 assert.ok(initial.height>=(width<700?330:420));
 const schedule=p.getByRole('region',{name:'Schedule',exact:true});
 if(width>700){
  const a=await schedule.boundingBox(),b=await map.boundingBox();
  assert.ok(b.x>a.x&&b.width>a.width);
 }
 await map.getByRole('button',{name:'Show a route',exact:true}).click();
 await map.getByRole('group',{name:'Travel mode'}).waitFor();
 const after=await surface.boundingBox();
 assert.ok(Math.abs(after.height-initial.height)<1&&Math.abs(after.width-initial.width)<1,'opening route planner must not change map size');
 const modes=await map.getByRole('group',{name:'Travel mode'}).getByRole('button').all();
 const bounds=await Promise.all(modes.map(m=>m.boundingBox()));
 assert.ok(bounds.every(b=>Math.abs(b.width-bounds[0].width)<1&&b.height>=44));
 await map.getByRole('button',{name:'Full screen',exact:true}).click();
 const modal=p.getByRole('dialog',{name:'Full-screen itinerary map'});
 await modal.getByRole('button',{name:'Close full screen'}).waitFor();
 assert.ok(await modal.locator('.leaflet-marker-icon').count()>0);
 await p.keyboard.press('Escape');
 assert.equal(await modal.isVisible(),false);
 await p.waitForFunction(()=>document.activeElement?.textContent?.trim()==='Full screen');
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));

});
