const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
for(const width of [390,1280])test('Explore filters by category and retains a selected city at '+width,async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width,height:880}});
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(_ok,err)=>err({code:1})}}));
  let chosen;
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.pathname==='/api/discover'){
    chosen=u.searchParams;
    const category=chosen.get('category')||'';
    if(chosen.get('type')==='restaurants'){
     return route.fulfill({json:{places:[{id:'food-fixture',name:'Example restaurant',latitude:Number(chosen.get('lat')),longitude:Number(chosen.get('lng')),kind:'restaurant',cuisine:['Italian'],rating:4.5}]}});
    }
    if(category==='pharmacies')return route.fulfill({status:503,json:{message:'Unavailable'}});
    const name={'':'Example park',culture:'Example gallery',groceries:'Example supermarket',malls:'Example shopping centre',lodging:'Example guesthouse',transit:'Example train station',bus:'Example bus stop',police:'Example police station',fuel:'Example fuel'}[category];
    return route.fulfill({json:{places:name?[{id:category||'park',name,latitude:Number(chosen.get('lat')),longitude:Number(chosen.get('lng')),kind:category||'park',rating:null}]:[]}});
   }
   return u.origin===new URL(base).origin?route.continue():route.abort();
  });
  await page.goto(base+'/attractions');
  const list=page.getByRole('region',{name:'Nearby places'});
  const heading=name=>list.getByRole('heading',{name,exact:true});
  await page.getByText('Location permission denied. Search for a city to explore.',{exact:true}).waitFor();
  assert.equal(chosen,undefined);
  assert.equal(await page.getByText('Melbourne (example)',{exact:false}).count(),0);
  assert.equal(await list.count(),0);
  const search=page.getByRole('button',{name:'Search',exact:true});
  const locate=page.getByRole('button',{name:'Use my location',exact:true});
  for(const action of [search,locate]) {
   const bounds=await action.boundingBox();
   assert.ok(bounds && bounds.x>=0 && bounds.x+bounds.width<=width);
  }
  await page.getByRole('button',{name:'Search for a city',exact:true}).click();
  assert.equal(await page.getByLabel('City or coordinates').evaluate(input=>input===document.activeElement),true);
  await page.getByLabel('City or coordinates').fill('48.8566, 2.3522');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await heading('Example park').waitFor();
  assert.equal(chosen.get('lat'),'48.8566');
  assert.equal(chosen.has('category'),false);
  const type=page.getByLabel('Place type',{exact:true});
  const filters=page.getByRole('button',{name:'Filters',exact:true});
  if(width>=851){
   const row=page.getByRole('group',{name:'Category filters'});
   const [left,kind,distance,area]=await Promise.all([filters,type,page.getByLabel('Distance radius'),row].map(item=>item.boundingBox()));
   // Filters now form one compact, left-aligned row over the city canvas.
   assert.ok(Math.abs(left.x-area.x)<1&&distance.x+distance.width<=area.x+area.width+1);
   assert.ok(left.x+left.width<kind.x&&kind.x+kind.width<distance.x);
   assert.ok([kind,distance].every(box=>Math.abs(box.y-left.y)<1&&Math.abs(box.height-left.height)<1));
  }
  const categoryNav=page.getByRole('group',{name:'What are you looking for?'});
  assert.deepEqual(await categoryNav.getByRole('button').allTextContents(),['Sightseeing','Food & Drink','Stays','Transport','Travel Essentials']);
  assert.equal(await categoryNav.getByRole('button',{name:'Supermarkets',exact:true}).count(),0);
  const boxes=await categoryNav.getByRole('button').evaluateAll(buttons=>buttons.map(b=>[b.offsetWidth,b.offsetHeight]));
  assert.ok(boxes.every(([w,h])=>Math.abs(w-boxes[0][0])<=1&&Math.abs(h-boxes[0][1])<=1&&h>=44));
  assert.equal(await type.isVisible(),true);
  assert.equal(await page.getByLabel('Distance radius').isVisible(),true);
  assert.equal(await type.locator('option[value=groceries]').count(),0);
  await filters.click();
  assert.equal(await filters.getAttribute('aria-expanded'),'true');
  await page.getByLabel('Sort by').waitFor();
  await filters.click();
  assert.equal(await page.getByLabel('Sort by').isVisible(),false);
  await type.selectOption('culture');
  await heading('Example gallery').waitFor();assert.equal(chosen.get('category'),'culture');
  await page.getByRole('button',{name:'Travel essentials'}).click();
  await heading('Example supermarket').waitFor();assert.equal(chosen.get('category'),'groceries');
  assert.equal(chosen.get('radius'),'3');assert.equal(await heading('Example gallery').count(),0);
  assert.equal(await list.getByText('Opening hours not confirmed.').count(),1);
  assert.equal(await filters.isVisible(),false);
  await page.getByLabel('City or coordinates').fill('35.6762, 139.6503');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.ww-discovery-area-name')?.textContent.includes('139.6503'));
  await type.selectOption('fuel');
  await heading('Example fuel').waitFor();assert.equal(chosen.get('lat'),'35.6762');
  await type.selectOption('malls');
  await heading('Example shopping centre').waitFor();assert.equal(chosen.get('category'),'malls');
  assert.equal(await heading('Example supermarket').count(),0);
  await page.getByRole('button',{name:'Transport',exact:true}).click();
  await heading('Example train station').waitFor();assert.equal(chosen.get('category'),'transit');
  assert.equal(chosen.get('lat'),'35.6762');
  await type.selectOption('bus');
  await heading('Example bus stop').waitFor();assert.equal(chosen.get('category'),'bus');
  assert.equal(await heading('Example train station').count(),0);
  await page.getByRole('button',{name:'Stays',exact:true}).click();
  await page.getByLabel('Accommodation type').waitFor();
  assert.equal(await type.isVisible(),false);
  await heading('Example guesthouse').waitFor();
  assert.equal(chosen.get('type'),'attractions');assert.equal(chosen.get('category'),'lodging');
  await page.getByRole('button',{name:'Food & Drink',exact:true}).click();
  await heading('Example restaurant').waitFor();
  assert.equal(chosen.get('type'),'restaurants');assert.equal(chosen.has('category'),false);
  assert.equal(chosen.get('lat'),'35.6762');assert.equal(await heading('Example guesthouse').count(),0);
  await page.getByLabel('Cuisine',{exact:true}).selectOption('italian');
  await page.waitForFunction(()=>new URLSearchParams(location.search).get('view')==='food');
  await heading('Example restaurant').waitFor();assert.equal(chosen.get('cuisine'),'italian');
  await filters.click();
  await page.getByLabel('Sort by').selectOption('distance');
  await page.getByRole('button',{name:'Travel essentials'}).click();
  await heading('Example supermarket').waitFor();
  assert.equal(chosen.get('cuisine'),'');
  await type.selectOption('police');
  await heading('Example police station').waitFor();assert.equal(chosen.get('category'),'police');
  await type.selectOption('toilets');
  await list.getByText('None found in this area.',{exact:false}).waitFor();
  await type.selectOption('pharmacies');
  await list.getByRole('alert').waitFor();
  await list.getByRole('button',{name:'Retry search'}).waitFor();
  await page.getByRole('button',{name:'Sightseeing'}).click();
  await heading('Example park').waitFor();assert.equal(chosen.has('category'),false);
  await filters.click();
  assert.equal(await page.getByLabel('Distance radius').isVisible(),true);
  assert.equal(await type.isVisible(),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  chosen=undefined;
  await page.goto(base+'/attractions?view=food');
  await page.getByText('Location permission denied. Search for a city to explore.',{exact:true}).waitFor();
  assert.equal(chosen,undefined);
  await page.getByLabel('City or coordinates').fill('1.3521, 103.8198');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await heading('Example restaurant').waitFor();
  assert.equal(chosen.get('lat'),'1.3521');
  assert.equal(chosen.get('type'),'restaurants');
 }finally{await browser.close();}
});

for(const manual of [false,true])test('Explore '+(manual?'keeps a manual city when location responds late':'starts results at the granted location'),async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage();
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:ok=>{window.resolveExploreLocation=()=>ok({coords:{latitude:35.6812,longitude:139.7671}});}}}));
  const requests=[],localLookups=[];
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.pathname==='/api/city-guide'&&u.searchParams.get('mode')==='local'){
    localLookups.push([u.searchParams.get('lat'),u.searchParams.get('lng')]);
    return route.fulfill({json:{city:{name:'Tokyo',lat:35.68,lng:139.77,country:'JP',zone:'Asia/Tokyo'}}});
   }
   if(u.pathname==='/api/discover'){
    requests.push(u.searchParams.get('lat'));
    return route.fulfill({json:{places:[{id:'located-park',name:'Located test park',latitude:Number(u.searchParams.get('lat')),longitude:Number(u.searchParams.get('lng')),kind:'park',rating:null}]}});
   }
   return u.origin===new URL(base).origin?route.continue():route.abort();
  });
  await page.goto(base+'/attractions');
  await page.waitForFunction(()=>document.querySelector('.ww-discovery-area-name')?.textContent.includes('Finding your location…'));
  assert.deepEqual(requests,[]);
  if(manual){
   await page.getByLabel('City or coordinates').fill('48.8566, 2.3522');
   await page.getByRole('button',{name:'Search',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('.ww-discovery-area-name')?.textContent.includes('48.8566'));
  }
  await page.evaluate(()=>window.resolveExploreLocation());
  await page.getByRole('heading',{name:'Located test park',exact:true}).waitFor();
  assert.deepEqual(requests,[manual?'48.8566':'35.6812']);
  if(manual)assert.match(await page.locator('.ww-discovery-area-name').textContent(),/48\.8566/);
  else await page.waitForFunction(()=>document.querySelector('.ww-discovery-area-name')?.textContent.includes('Tokyo'));
  assert.deepEqual(localLookups,manual?[]:[['35.68','139.77']]);
  assert.deepEqual(requests,[manual?'48.8566':'35.6812']);
 }finally{await browser.close();}
});

for(const width of [390,1280])test('Explore keeps the full continuous directory and pins without pagination or extra requests at '+width,async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width,height:950}});
  let searches=0;
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(_ok,err)=>err({code:1})}}));
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.pathname==='/api/discover'){
    searches+=1;
    const groceries=u.searchParams.get('category')==='groceries';
    const places=Array.from({length:groceries?25:5},(_,i)=>({id:'place-'+i,name:(groceries?'Market ':'Sight ')+String(i+1).padStart(2,'0'),latitude:48.8566+i*.00015,longitude:2.3522+i*.00025,kind:groceries?'supermarket':'park',rating:null}));
    return route.fulfill({json:{places}});
   }
   return u.origin===new URL(base).origin?route.continue():route.abort();
  });
  await page.goto(base+'/attractions');
  await page.getByLabel('City or coordinates').fill('48.8566, 2.3522');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.getByText('5 matching places',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Travel Essentials',exact:true}).click();
  const results=page.getByRole('region',{name:'Nearby places'});
  const cards=results.getByRole('region',{name:'Place result cards'});
  await results.getByText('25 matching places',{exact:true}).waitFor();
  assert.equal(await cards.getByRole('article').count(),25);
  assert.equal(await results.getByRole('navigation',{name:'Place results pages'}).count(),0);
  const map=page.locator('.ww-explore-map');
  assert.equal(await map.evaluate(el=>getComputedStyle(el).position),'static');
  const metrics=()=>page.evaluate(()=>{
   const frame=document.querySelector('.ww-explore-map').getBoundingClientRect();
   const list=document.querySelector('.ww-place-list').getBoundingClientRect();
   const viewport=document.querySelector('.ww-scroll-panel-viewport');
   const items=[...viewport.querySelectorAll('article')].map(node=>node.getBoundingClientRect());
   return {separation:list.top-frame.bottom,mapWidth:frame.width,
    allWithin:items.every(card=>card.left>=list.left+11&&card.right<=list.right-11),
    overflow:getComputedStyle(viewport).overflowY,scrollBar:getComputedStyle(viewport).scrollbarWidth,overflowPx:viewport.scrollHeight-viewport.clientHeight};
  });
  const initial=await metrics();
  // The approved map-first layout has the entire directory underneath the full-width canvas.
  assert.ok(initial.separation>=-1&&initial.mapWidth>=width-2);
  assert.ok(initial.allWithin);
  assert.equal(await cards.getByRole('heading',{name:'Market 01'}).evaluate(el=>getComputedStyle(el).textAlign),'left');
  const last=cards.getByRole('heading',{name:'Market 25',exact:true});
  if(width>=1024){
   assert.ok(initial.separation>=-1);
   assert.equal(initial.overflow,'auto');
   assert.equal(initial.scrollBar,'none');
   assert.ok(initial.overflowPx>0);
   await results.getByText('Scroll to see more').waitFor();
   await cards.evaluate(el=>el.scrollIntoView({block:'center'}));
   await cards.hover();
   await page.mouse.wheel(0,540);
   await page.waitForFunction(()=>document.querySelector('.ww-explore-results-panel .ww-scroll-panel-viewport').scrollTop>0);
   assert.ok((await metrics()).separation>=-1);
  }else{
   assert.equal(initial.overflow,'auto');
   assert.ok(initial.overflowPx>0);
   await results.getByText('Scroll to see more').waitFor();
   await cards.press('End');
   await page.waitForFunction(()=>document.activeElement.scrollTop>0);
   await last.scrollIntoViewIfNeeded();
   const box=await last.boundingBox();
   assert.ok(box.y>=0&&box.y+box.height<=950);
  }
  assert.equal(await map.locator('path.leaflet-interactive').count(),25);
  assert.equal(searches,2);
  await page.getByRole('button',{name:'Sightseeing',exact:true}).click();
  await results.getByRole('heading',{name:'Sight 01',exact:true}).waitFor();
  assert.equal(await cards.evaluate(el=>el.scrollTop),0);
  assert.equal(searches,3);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }finally{await browser.close();}
});

test('Explore suggests Melbourne, Australia for melborne even when location is denied',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_ok,fail)=>fail({code:1})},configurable:true}));
 await page.route('https://geocoding-api.open-meteo.com/**',r=>r.fulfill({json:{results:[{name:'Melborne',admin1:'Alabama',country:'United States',latitude:33.3,longitude:-86.7}]}}));
 await page.route('**/api/discover?*',r=>r.fulfill({json:{places:[]}}));
 await page.goto(base+'/attractions');
 await page.getByLabel('City or coordinates').fill('melborne');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 const australia=page.getByRole('button',{name:'Melbourne, Australia',exact:true});
 await australia.waitFor();
 await australia.click();
 await page.getByText(/Map area: Melbourne, Australia/).waitFor();
});

test('Explore desktop keyboard and marker both scroll inside the list without resizing the map',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1440,height:820}});
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_ok,fail)=>fail({code:1})},configurable:true}));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/api/discover')return route.fulfill({json:{places:Array.from({length:24},(_,i)=>({id:'test-'+i,name:(i+1)+' Long-named local market, museum, and garden in a historic suburb',latitude:48.8566+(i%6)*.0005,longitude:2.3522+Math.floor(i/6)*.0005,kind:'park',rating:null}))}});
  return url.origin===new URL(base).origin?route.continue():route.abort();
 });
 await page.goto(base+'/attractions');
 await page.getByLabel('City or coordinates').fill('48.8566, 2.3522');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 const cards=page.getByRole('region',{name:'Place result cards'});
 const map=page.locator('.ww-explore-map .ww-map-canvas'), mapSize=()=>map.evaluate(el=>[el.clientWidth,el.clientHeight]);
 await cards.getByRole('article').first().waitFor();
 const originalSize=await mapSize();
 await cards.focus();
 await page.keyboard.press('End');
 await page.waitForFunction(()=>{
  const list=document.querySelector('.ww-explore-results-panel .ww-scroll-panel-viewport');
  return list.scrollHeight>list.clientHeight&&Math.abs(list.scrollHeight-list.clientHeight-list.scrollTop)<=2;
 });
 assert.ok(await cards.evaluate(el=>el===document.activeElement));
 await page.keyboard.press('Home');
 await page.waitForFunction(()=>document.querySelector('.ww-explore-results-panel .ww-scroll-panel-viewport').scrollTop===0);
 await page.emulateMedia({reducedMotion:'reduce'});
 const cardsBefore=await cards.evaluate(el=>el.scrollTop);
 // Dispatch an actual Leaflet marker click without relying on overlapping pin geometry.
 await page.locator('.ww-explore-map path.leaflet-interactive').last().dispatchEvent('click');
 await page.waitForFunction(before=>document.querySelector('.ww-explore-results-panel .ww-scroll-panel-viewport').scrollTop>before,cardsBefore);
 assert.equal(await cards.locator('article.border-blue-600').count(),1);
 assert.deepEqual(await mapSize(),originalSize);
});
