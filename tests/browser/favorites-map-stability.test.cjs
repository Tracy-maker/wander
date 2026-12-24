const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {mkdirSync}=require('node:fs');const path=require('node:path');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787',origin=new URL(base).origin;
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const places=[...Array.from({length:18},(_,i)=>({id:'jp-'+i,name:'Tokyo test place '+i,kind:i%3===0?'food':'attraction',latitude:35.71+(i%4)*.005,longitude:139.77+Math.floor(i/4)*.005,city:{name:'Tokyo',country:'JP'}})),...Array.from({length:8},(_,i)=>({id:'id-'+i,name:'Bali test place '+i,kind:'attraction',latitude:-8.65+i*.003,longitude:115.22,city:{name:'Bali',country:'ID'}})),...Array.from({length:5},(_,i)=>({id:'au-'+i,name:'Melbourne test place '+i,kind:'attraction',latitude:-37.81+i*.003,longitude:144.96,city:{name:'Melbourne',country:'AU'}})),{id:'unmapped',name:'Unpinned test place',kind:'attraction',city:{name:'Bali',country:'ID'}}];
const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+AULsAAAAASUVORK5CYII=','base64');
for(const width of [390,1440])test('Favorites: multi-country map keeps the user camera and groups dense true locations at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});page.setDefaultTimeout(10000);let unexpected=0;
 await page.addInitScript(saved=>{if(!sessionStorage.getItem('favorites-map-seed')){sessionStorage.setItem('favorites-map-seed','1');localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'AUD',currencyManual:true,saved,expenses:[]}));}},places);
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='tile.openstreetmap.org')return r.fulfill({contentType:'image/png',body:tile});if(u.origin!==origin)return r.abort();if(u.pathname==='/api/travel-agent'||u.pathname==='/api/route-estimate'&&r.request().method()==='POST')unexpected++;return u.pathname.startsWith('/api/')?r.fulfill({status:503,json:{error:'fixture unavailable'}}):r.continue();});
 await page.goto(base+'/trip#trip-favorites');const map=page.getByRole('region',{name:'Saved places map'});await map.getByText('31 pinned',{exact:true}).waitFor();await map.locator('.leaflet-tile-loaded').first().waitFor();
 const zoom=()=>map.locator('.leaflet-tile-loaded').evaluateAll(imgs=>Math.max(...imgs.map(i=>Number(new URL(i.src).pathname.split('/')[1])).filter(Number.isFinite)));
 const initial=await zoom();await map.locator('.leaflet-control-zoom-in').click();await page.waitForFunction(()=>document.querySelector('.ww-fieldnotes-pins .leaflet-tile-loaded')!==null);await page.waitForTimeout(600);const manual=await zoom();assert.ok(manual>initial,'user can manually zoom');
 await page.evaluate(()=>window.dispatchEvent(new Event('wander-workspace-applied')));await page.waitForTimeout(600);const after=await zoom();
 const anchors=await map.locator('.ww-itinerary-pin').evaluateAll(els=>els.map(e=>[e.style.marginLeft,e.style.marginTop]));
 if(process.env.FAVORITES_MAP_SCREENSHOTS){mkdirSync(process.env.FAVORITES_MAP_SCREENSHOTS,{recursive:true});await page.locator('#trip-favorites').screenshot({path:path.join(process.env.FAVORITES_MAP_SCREENSHOTS,'favorites-'+width+'.png')});}
 assert.equal(after,manual,'unrelated storage refresh must not reset user zoom');
 assert.ok(anchors.every(([x,y])=>x==='-16px'&&y==='-16px'),'no marker may be visually displaced to fabricated coordinates');
 await map.getByRole('button',{name:'Full screen',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Full-screen itinerary map'});await dialog.waitFor();await dialog.locator('.leaflet-tile-loaded').first().waitFor();await dialog.getByRole('button',{name:'Close full screen'}).click();await map.locator('.leaflet-tile-loaded').first().waitFor();await page.waitForTimeout(300);assert.equal(await zoom(),manual,'full-screen transition preserves the user camera');
 await map.getByRole('button',{name:'Fit saved places',exact:true}).click();await page.waitForTimeout(500);assert.equal(await zoom(),initial);
 const groups=map.locator('.leaflet-marker-icon[aria-label*="nearby saved places"]');assert.ok(await groups.count()>0,'dense locations have selectable group markers, not displaced single pins');await groups.first().click();await map.getByRole('button',{name:/test place/}).first().waitFor();
 if(width>=960){const list=page.getByRole('region',{name:'Favorite city groups'});for(const summary of await list.locator('.ww-favorite-city-disclosure>summary').all())await summary.click();await page.waitForTimeout(150);const before=await map.boundingBox();assert.ok(await list.evaluate(e=>e.scrollHeight>e.clientHeight),'desktop list has independent scroll');await list.evaluate(e=>e.scrollTop=e.scrollHeight);const afterBox=await map.boundingBox();assert.ok(Math.abs(afterBox.y-before.y)<=1,'list scroll must not move map');}
 await page.getByRole('combobox',{name:'Favorite type'}).selectOption('food');await map.getByText('6 pinned',{exact:true}).waitFor();
 assert.equal(unexpected,0);assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')).saved.length),places.length);
});
