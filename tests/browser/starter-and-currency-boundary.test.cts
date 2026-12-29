const assert = require('node:assert/strict');
const { test } = require('node:test');
const { chromium } = require('playwright');
type Context = import('node:test').TestContext;
type Page = import('playwright').Page;
const base = process.env.TEST_APP_URL || 'http://127.0.0.1:8787';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw Error('Run against a local application.');

async function open(t: Context, width: number): Promise<Page> {
 const browser = await chromium.launch();
 t.after(() => browser.close());
 const p: Page = await browser.newPage({ viewport: { width, height: 900 }, timezoneId: 'Australia/Melbourne', reducedMotion: 'reduce' });
 p.setDefaultTimeout(10000);
 await p.clock.setFixedTime(new Date('2026-12-12T08:00:00Z'));
 return p;
}
for (const width of [390, 1280]) test('shortening a trip requires an explicit new day at '+width,async (t: Context)=>{
 const page=await open(t,width);
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.origin!==new URL(base).origin)return r.abort();
  if(url.pathname==='/api/discover')return r.fulfill({json:{places:[{id:'test-park',name:'Tokyo Trial Garden',latitude:35.69,longitude:139.745,kind:'park',source:'OpenStreetMap'}]}});
  if(url.pathname.startsWith('/api/'))return r.fulfill({json:{places:[],cities:[]}});
  return r.continue();
 });
 await page.goto(base+'/attractions?destination=Tokyo&lat=35.68&lng=139.76');
 await page.getByRole('button',{name:'Explore Tokyo Trial Garden',exact:true}).click();
 await page.getByRole('dialog',{name:'Tokyo Trial Garden',exact:true}).getByRole('button',{name:'Add Tokyo Trial Garden to a trip',exact:true}).click();
 await page.getByRole('link',{name:'Create a trip with this place',exact:true}).click();
 const form=page.getByRole('form',{name:'Create a starter itinerary'});
 await form.getByLabel('Days',{exact:true}).fill('5');
 const day=form.getByLabel('Day for Tokyo Trial Garden');
 await day.selectOption('3');
 await form.getByLabel('Days',{exact:true}).fill('2');
 assert.equal(await day.inputValue(),'unavailable');
 assert.equal(await day.getAttribute('aria-invalid'),'true');
 if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await form.getByRole('alert').getByText(/selected day is no longer available/i).waitFor();
 assert.equal(await page.getByRole('button',{name:'Save to My Trip',exact:true}).count(),0);
 assert.equal(await page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1')),null);
 await day.selectOption('2');
 if(!await form.getByLabel('Departure city',{exact:true}).inputValue())await form.getByLabel('Departure city',{exact:true}).fill('Sydney, Australia');
 await form.getByRole('button',{name:'Review trip',exact:true}).click();
 await page.getByText(/Day 2 .*Tokyo Trial Garden/).waitFor();
});

test('currency uses position only after an explicit spending action and not while planning',async (t: Context)=>{
 const page=await open(t,390);
 const requests:string[]=[];
 await page.addInitScript(()=>{
  const win=window as typeof window&{tripGeoProbes:number};
  win.tripGeoProbes=0;
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{
   getCurrentPosition(success:(position:{coords:{latitude:number;longitude:number}})=>void){
    win.tripGeoProbes++;success({coords:{latitude:-37.8136,longitude:144.9631}});
   },
   watchPosition(){win.tripGeoProbes++;return 1;},clearWatch(){}
  }});
 });
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/trip-location'){requests.push(u.pathname+u.search);return r.fulfill({json:{currency:'AUD'}});}
  if(u.pathname.startsWith('/api/'))return r.fulfill({json:{places:[],cities:[]}});
  return r.continue();
 });
 const count=()=>page.evaluate(()=>(window as typeof window&{tripGeoProbes:number}).tripGeoProbes);
 await page.goto(base);
 await page.getByRole('link',{name:'Plan your first trip',exact:true}).click();
 await page.getByRole('form',{name:'Create a starter itinerary'}).waitFor();
 assert.equal(await count(),0);
 await page.getByRole('link',{name:'Daily Spending',exact:true}).click();
 await page.getByRole('heading',{name:'Log spending',exact:true}).waitFor();
 assert.equal(await count(),0);
 assert.deepEqual(requests,[]);
 await page.getByRole('button',{name:/Use local currency/}).click();
 const selector=page.getByLabel('Budget currency');
 await page.waitForFunction(()=>document.querySelector<HTMLSelectElement>('[aria-label="Budget currency"]')?.value==='AUD');
 assert.equal(await selector.inputValue(),'AUD');
 assert.deepEqual(requests,['/api/trip-location?lat=-37.814&lng=144.963']);
 assert.equal(await count(),1);
});

test('native Back restores a manually selected city without writing a trip or favorites',async (t: Context)=>{
 const page=await open(t,390);
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.origin!==new URL(base).origin)return r.abort();
  if(url.pathname==='/api/discover')return r.fulfill({json:{places:[{id:'test-park',name:'Tokyo Trial Garden',latitude:35.69,longitude:139.745,kind:'park',source:'OpenStreetMap'}]}});
  if(url.pathname.startsWith('/api/'))return r.fulfill({json:{places:[],cities:[]}});
  return r.continue();
 });
 await page.goto(base+'/attractions');
 await page.getByLabel('City or coordinates').fill('Tokyo');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 await page.getByRole('button',{name:'Explore Tokyo Trial Garden',exact:true}).click();
 await page.getByRole('dialog',{name:'Tokyo Trial Garden',exact:true}).getByRole('button',{name:'Add Tokyo Trial Garden to a trip',exact:true}).click();
 await page.getByRole('link',{name:'Create a trip with this place',exact:true}).click();
 await page.getByRole('form',{name:'Create a starter itinerary'}).waitFor();
 await page.goBack();
 await page.getByRole('button',{name:'Explore Tokyo Trial Garden',exact:true}).waitFor();
 assert.match(await page.locator('.ww-discovery-area-name').innerText(),/Tokyo/);
 assert.equal(await page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1')),null);
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('wanderwhiz.trip.v1')||'{}').saved||[]),[]);
 assert.equal(new URL(page.url()).search,'','no coordinates added to the Explore URL');
});
