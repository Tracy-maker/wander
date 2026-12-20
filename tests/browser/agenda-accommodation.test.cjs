const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base);
if(!['localhost','127.0.0.1'].includes(origin.hostname))throw Error('Local server required');

for(const width of [390,1440]) test('Agenda stay link preserves a known city, radius and selected calendar day at '+width,async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width,height:900}});
  await page.clock.setFixedTime(new Date('2026-12-16T02:00:00Z'));
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(_ok,err)=>err({code:1})}}));
  const queries=[];
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin.origin)return r.abort();
   if(u.pathname==='/api/discover'){
    queries.push(Object.fromEntries(u.searchParams));
    const places=u.searchParams.get('category')==='lodging'?[{id:'hotel-fixture',name:'Example guesthouse',latitude:35.6762,longitude:139.6503,kind:'guest_house',rating:null,source:'OpenStreetMap'}]:[];
    return r.fulfill({json:{places}});
   }
   if(u.pathname==='/api/events')return r.fulfill({json:{events:[],holidays:[],sources:['Fixture calendar'],partial:false}});
   if(u.pathname.startsWith('/api/'))return r.fulfill({json:{places:[]}});
   return r.continue();
  });
  await page.goto(base+'/events');
  assert.equal(await page.getByRole('link',{name:/Find a stay near/}).count(),0);
  await page.goto(base+'/events?destination=Tokyo%2C+Japan&lat=35.6762&lng=139.6503&date=2026-12-18');
  const on18=page.getByRole('button',{name:/^2026-12-18 ·/});
  await on18.waitFor();
  assert.equal(await on18.getAttribute('aria-pressed'),'true');
  const on20=page.getByRole('button',{name:/^2026-12-20 ·/});
  await on20.click();
  const stay=page.getByRole('link',{name:/Find a stay near Tokyo/});
  const link=new URL(await stay.getAttribute('href'),base);
  assert.equal(link.searchParams.get('category'),'lodging');
  assert.equal(link.searchParams.get('destination'),'Tokyo, Japan');
  await stay.click();
  await page.getByRole('heading',{name:'Example guesthouse'}).waitFor();
  assert.ok(queries.some(q=>q.category==='lodging'&&q.radius==='3'&&q.lat==='35.6762'&&q.lng==='139.6503'));
  assert.equal(await page.getByRole('button',{name:'Stays',exact:true}).getAttribute('aria-pressed'),'true');
  await page.getByLabel('Distance radius').selectOption('5');
  await page.waitForURL(url=>url.searchParams.get('radius')==='5');
  assert.equal(new URL(page.url()).searchParams.get('destination'),'Tokyo, Japan');
  await page.reload();
  await page.getByRole('heading',{name:'Example guesthouse'}).waitFor();
  assert.ok(queries.some(q=>q.category==='lodging'&&q.radius==='5'&&q.lat==='35.6762'));
  await page.goBack();
  await on20.waitFor();
  assert.equal(await on20.getAttribute('aria-pressed'),'true');
  assert.equal(new URL(page.url()).searchParams.get('date'),'2026-12-18');
  await page.goForward();
  await page.getByRole('heading',{name:'Example guesthouse'}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('radius'),'5');
  await page.getByRole('link',{name:'Back to Agenda'}).click();
  await on20.waitFor();
  assert.equal(await on20.getAttribute('aria-pressed'),'true');
  await page.goto(base+'/attractions?destination=Tokyo%2C+Japan&lat=35.6762&lng=139.6503&category=unexpected');
  await page.waitForFunction(()=>!document.querySelector('[aria-label="Nearby places"] [role="status"]')?.textContent?.includes('Loading'));
  assert.notEqual(await page.getByLabel('Place type',{exact:true}).inputValue(),'lodging');
 }finally{await browser.close();}
});
