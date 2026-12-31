const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname),'Only local fixture tests are allowed');
const places=Array.from({length:9},(_,i)=>({id:'atlas-'+i,name:i===8?'An exceptional place with a long local name and Riverfront Gardens – International Cultural and Historic Centre':'Discoverable park '+(i+1),latitude:-37.81+i*.0015,longitude:144.96+i*.001,kind:'park',rating:null,address:'Fixture address '+(i+1)}));
for(const width of [320,390,1440])test('map-first atlas synchronizes focus, directory, real pins and explicit actions at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
 let calls=0;
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(_,fail)=>fail({code:1})}}));
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin!==base.origin)return route.abort();
  if(u.pathname==='/api/discover'){
   calls++;return route.fulfill({json:{places}});
  }
  return route.continue();
 });
 await page.goto(base.origin+'/attractions');
 await page.getByLabel('City or coordinates').fill('-37.81, 144.96');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 const focus=page.getByRole('region',{name:'Place in focus'}),directory=page.getByRole('region',{name:'Nearby places'});
 await focus.waitFor();await directory.getByText('9 matching places').waitFor();
 // Search is the primary action; both use the shared accessible control geometry.
 const searchButton=page.getByRole('button',{name:'Search',exact:true}),locateButton=page.getByRole('button',{name:'Use my location',exact:true});
 for(const control of [searchButton,locateButton])assert.ok(await control.evaluate(el=>el.getBoundingClientRect().height>=44&&getComputedStyle(el).borderRadius==='9px'));
 assert.notEqual(await searchButton.evaluate(el=>getComputedStyle(el).backgroundColor),await locateButton.evaluate(el=>getComputedStyle(el).backgroundColor));
 const categoryLabels=page.getByRole('group',{name:'What are you looking for?'}).locator('button>span');
 assert.ok(await categoryLabels.evaluateAll(labels=>labels.every(label=>label.getBoundingClientRect().width<=label.parentElement.getBoundingClientRect().width+1)),'Category labels fit their touch controls');
 if(process.env.CONSISTENCY_SCREENSHOTS)await page.screenshot({path:process.env.CONSISTENCY_SCREENSHOTS+'/explore-'+width+'.png',fullPage:true,animations:'disabled'});
 const map=page.locator('.ww-explore-map .ww-map-canvas');
 const mapBox=await map.boundingBox(),listBox=await directory.boundingBox();
 assert.ok(mapBox.width>=width-1&&listBox.y>=mapBox.y+mapBox.height-1,'Map must occupy the full-width canvas, with the directory below it');
 if(width===1440){const toolbarBox=await page.getByRole('region',{name:'Explore search and filters'}).boundingBox();assert.ok(mapBox.height-toolbarBox.height>220,'Keep a usable map area beneath the controls');}
 assert.equal(await directory.getByRole('article').count(),places.length);
 assert.equal(await map.locator('path.leaflet-interactive').count(),places.length);
 if(width===320){
  const widths=await Promise.all([page.getByLabel('Place type',{exact:true}),page.getByLabel('Distance radius',{exact:true})].map(control=>control.boundingBox()));
  assert.ok(widths.every(box=>box.width>=120),'Narrow filter labels must fit their selected values');
 }
 if(width<500){
  const full=page.getByRole('button',{name:'Full screen map',exact:true});
  await full.scrollIntoViewIfNeeded();
  const target=await full.evaluate(el=>{const box=el.getBoundingClientRect();return el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));});
  assert.equal(target,true,'The floating Pip must not obscure the map control');
  await full.click();await page.getByRole('dialog',{name:'Interactive places map'}).waitFor();
  await page.getByRole('button',{name:'Close full screen',exact:true}).click();
  await full.waitFor();
 }

 const selectedName=()=>directory.locator('article.border-blue-600 h3').getAttribute('aria-label');
 assert.equal((await focus.locator('.ww-atlas-focus-name').textContent()),await selectedName());
 // Select the last location by its visible directory button, not via a state setter.
 const last=places.at(-1);
 await directory.getByRole('button',{name:'Show '+last.name+' on map'}).click();
 await focus.locator('.ww-atlas-focus-name').filter({hasText:last.name}).waitFor();
 assert.equal(await selectedName(),last.name);
 assert.equal(await map.locator('path.leaflet-interactive[fill="#276a65"]').count(),1);
 assert.equal(calls,1,'Selecting a pin must never request new destination listings');
 await focus.getByRole('button',{name:'Save '+last.name+' in focus',exact:true}).click();
 await directory.getByRole('button',{name:'Unsave '+last.name,exact:true}).waitFor();
 await focus.getByRole('button',{name:'Unsave '+last.name+' in focus',exact:true}).click();
 await directory.getByRole('button',{name:'Save '+last.name,exact:true}).waitFor();
 await focus.getByRole('button',{name:'Details for '+last.name+' in focus',exact:true}).click();
 const details=page.getByRole('dialog',{name:last.name});
 await details.waitFor();
 assert.match(await details.getByRole('link',{name:'Get directions to '+last.name,exact:true}).getAttribute('href'),/destination=/);
 await details.getByRole('button',{name:'Close place details'}).click();
 await details.waitFor({state:'hidden'});
 // Exercise the original Leaflet pin handler as well; it must update both focus and directory.
 await map.locator('path.leaflet-interactive').first().dispatchEvent('click');
 await page.waitForFunction(name=>document.querySelector('.ww-atlas-focus-name')?.textContent!==name,last.name);
 assert.equal((await focus.locator('.ww-atlas-focus-name').textContent()),await selectedName());
 assert.equal(calls,1);
 if(width===320){
  // Simulate increased text size, including the long place title and wrapped tab labels.
  await page.evaluate(()=>document.documentElement.style.fontSize='200%');
  await directory.getByRole('button',{name:'Show '+last.name+' on map'}).click();
  assert.equal(await selectedName(),last.name);
  assert.ok(await focus.getByRole('button',{name:'Details for '+last.name+' in focus',exact:true}).isVisible());
 }
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No horizontal page overflow');
});
