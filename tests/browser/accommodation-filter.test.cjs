const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');
for(const width of [390,1280])test('Accommodation filters map and list without changing the search at '+width,async()=>{
 const browser=await chromium.launch({executablePath:process.env.TEST_CHROMIUM_EXECUTABLE});
 try {
  const page=await browser.newPage({viewport:{width,height:880}});
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(_ok,err)=>err({code:1})}}));
  const kinds=['hotel','hostel','motel','guest_house','apartment','resort','camp_site','caravan_site','chalet'];
  const names=kinds.map((_,i)=>'Fixture stay '+(i+1));let requests=[];
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.pathname==='/api/discover'){
    requests.push(u.search);
    return route.fulfill({json:{places:u.searchParams.get('category')==='lodging'?kinds.map((kind,i)=>({id:'stay-'+i,name:names[i],kind,latitude:48.8566+i/10000,longitude:2.3522,rating:null,source:'OpenStreetMap',...(i<=1?{accommodationFacilities:{source:'OpenStreetMap',values:{wifi:i===0?'yes':'no'}}}:{})})):[]}});
   }
   return u.origin===new URL(base).origin?route.continue():route.abort();
  });
  await page.goto(base+'/attractions');
  await page.getByRole('button',{name:'Search for a city',exact:true}).click();
  await page.getByLabel('City or coordinates').fill('48.8566, 2.3522');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.getByRole('region',{name:'Nearby places'}).waitFor();
  await page.getByRole('button',{name:'Stays',exact:true}).click();
  await page.getByRole('heading',{name:names[0],exact:true}).waitFor();
  const before=requests.slice();
  const filter=page.getByLabel('Accommodation type');
  for(const [index,kind] of kinds.entries()){
   await filter.selectOption(kind);
   await page.getByRole('heading',{name:names[index],exact:true}).waitFor();
   assert.equal(await page.locator('.ww-discovery-card').count(),1);
   assert.equal(await page.locator('.ww-explore-map .leaflet-overlay-pane path').count(),1);
  }
  await filter.selectOption('');
  await page.getByRole('heading',{name:names[0],exact:true}).waitFor();
  assert.ok(await page.locator('.ww-discovery-card').count()>1);
  const facility=page.getByLabel(/Mapped facility/);
  await facility.selectOption('wifi');
  await page.getByRole('heading',{name:names[0],exact:true}).waitFor();
  assert.equal(await page.locator('.ww-discovery-card').count(),1);
  assert.equal(await page.locator('.ww-explore-map .leaflet-overlay-pane path').count(),1);
  await filter.selectOption('hostel');
  await page.getByText('No matching accommodation in these results.').waitFor();
  assert.equal(await page.locator('.ww-explore-map .leaflet-overlay-pane path').count(),0);
  await filter.selectOption('');
  await facility.selectOption('');
  await page.getByRole('heading',{name:names[1],exact:true}).waitFor();
  assert.deepEqual(requests,before);
  const original=new URLSearchParams(requests.at(-1));
  assert.equal(original.get('lat'),'48.8566');
  assert.equal(original.get('radius'),'3');
 }finally{await browser.close();}
});
