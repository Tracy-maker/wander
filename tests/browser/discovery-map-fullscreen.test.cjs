const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = new URL(process.env.TEST_APP_URL || 'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));

for (const width of [320,390,768,1024,1440,1920]) test('discovery map expands and restores focus at '+width, async t => {
 const browser=await chromium.launch(); t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850}});
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.origin!==base.origin)return r.abort();
  if(url.pathname==='/api/discover')return r.fulfill({json:{places:[],source:'fixture'}});
  return r.continue();
 });
 await page.goto(base.origin+'/attractions?lat=-37.81&lng=144.96');
 const open=page.getByRole('button',{name:'Full screen map',exact:true});
 if(!await open.count()){
  const field=page.getByLabel('City or coordinates',{exact:true});
  await field.fill('-37.81, 144.96');
  await page.getByRole('button',{name:'Search',exact:true}).click();
 }
 await open.focus();
 const canvas=page.locator('.ww-map-canvas');
 const needsSearchBefore=await page.getByRole("button",{name:"Search this area",exact:true}).count();
 const before=await canvas.boundingBox();
 await page.keyboard.press('Enter');
 const dialog=page.getByRole('dialog',{name:'Interactive places map'});
 await dialog.locator('.ww-map-canvas').waitFor();
 assert.equal(await dialog.evaluate(e=>e.matches(':modal')),true);
 const after=await canvas.boundingBox();
 assert.ok(after.height>before.height);
 assert.equal(await page.locator('.leaflet-container').count(),1);
 if(process.env.WW_MAP_EVIDENCE) await page.screenshot({path:process.env.WW_MAP_EVIDENCE+'/'+width+'-full.png'});
 await page.keyboard.press('Escape');
 await open.waitFor();
 await page.waitForFunction(()=>document.activeElement?.textContent?.includes('Full screen map'));
 assert.equal(await page.locator('dialog:modal').count(),0);
 assert.equal(await page.getByRole("button",{name:"Search this area",exact:true}).count(),needsSearchBefore);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(process.env.WW_MAP_EVIDENCE) await page.screenshot({path:process.env.WW_MAP_EVIDENCE+'/'+width+'-normal.png'});
});
