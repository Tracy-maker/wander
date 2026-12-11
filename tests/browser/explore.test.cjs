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
  await page.getByLabel('City or coordinates').fill('48.8566, 2.3522');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await heading('Example park').waitFor();
  assert.equal(chosen.get('lat'),'48.8566');
  assert.equal(chosen.has('category'),false);
  const type=page.getByLabel('Place type',{exact:true});
  const filters=page.getByRole('button',{name:'Filters',exact:true});
  const supermarket=page.getByRole('button',{name:'Supermarkets',exact:true});
  await supermarket.click();await heading('Example supermarket').waitFor();
  assert.equal(chosen.get('category'),'groceries');
  if(width<651){
   assert.equal(await type.isVisible(),false);
  }
  assert.equal(await page.getByLabel('Distance radius').isVisible(),false);
  await filters.click();
  assert.equal(await filters.getAttribute('aria-expanded'),'true');
  assert.equal(await type.locator('option:checked').textContent(),'Supermarkets');
  assert.equal(await type.evaluate(e=>getComputedStyle(e).borderRadius),await filters.evaluate(e=>getComputedStyle(e).borderRadius));
  if(width>760)assert.ok(Math.abs((await type.boundingBox()).height-(await filters.boundingBox()).height)<=1);

  await page.getByRole('button',{name:'Sightseeing',exact:true}).click();
  await type.selectOption('culture');
  await heading('Example gallery').waitFor();assert.equal(chosen.get('category'),'culture');
  await page.getByRole('button',{name:'Travel essentials'}).click();
  await heading('Example supermarket').waitFor();assert.equal(chosen.get('category'),'groceries');
  assert.equal(chosen.get('radius'),'3');assert.equal(await heading('Example gallery').count(),0);
  assert.equal(await list.getByText('Opening hours not confirmed.').count(),1);
  assert.equal(await page.getByLabel('Sort by').inputValue(),'distance');
  assert.equal(await page.getByLabel('Sort by').locator('option[value=rating]').count(),0);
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
  await page.getByRole('button',{name:'Travel essentials'}).click();
  await type.selectOption('lodging');
  await heading('Example guesthouse').waitFor();
  assert.equal(chosen.get('type'),'attractions');assert.equal(chosen.get('category'),'lodging');
  await page.getByRole('button',{name:'Food & drink',exact:true}).click();
  await heading('Example restaurant').waitFor();
  assert.equal(chosen.get('type'),'restaurants');assert.equal(chosen.has('category'),false);
  assert.equal(chosen.get('lat'),'35.6762');assert.equal(await heading('Example guesthouse').count(),0);
  await page.getByLabel('Cuisine',{exact:true}).selectOption('italian');
  await page.waitForFunction(()=>new URLSearchParams(location.search).get('view')==='food');
  await heading('Example restaurant').waitFor();assert.equal(chosen.get('cuisine'),'italian');
  await page.getByLabel('Sort by').selectOption('distance');
  await page.getByRole('button',{name:'Travel essentials'}).click();
  await heading('Example supermarket').waitFor();
  assert.equal(chosen.get('cuisine'),'');
  await type.selectOption('police');
  await heading('Example police station').waitFor();assert.equal(chosen.get('category'),'police');
  await type.selectOption('toilets');
  await list.getByText('None found in this area.',{exact:false}).waitFor();
  await type.selectOption('pharmacies');
  await list.getByRole('alert').getByRole('button',{name:'Retry search'}).waitFor();
  await page.getByRole('button',{name:'Sightseeing'}).click();
  await heading('Example park').waitFor();assert.equal(chosen.has('category'),false);
  await filters.click();
  assert.equal(await page.getByLabel('Distance radius').isVisible(),false);
  if(width<651)assert.equal(await type.isVisible(),false);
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
  const requests=[];
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());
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
  else assert.match(await page.locator('.ww-discovery-area-name').textContent(),/Current location/);
 }finally{await browser.close();}
});
