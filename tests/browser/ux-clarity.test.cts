const assert = require('node:assert/strict');
const { test } = require('node:test');
const { chromium } = require('playwright');
type TestContext = import('node:test').TestContext;
type Page = import('playwright').Page;
const base = process.env.TEST_APP_URL || 'http://127.0.0.1:8787';
if (!['localhost','127.0.0.1'].includes(new URL(base).hostname)) throw Error('Use a local test app.');

async function setup(t: TestContext, width: number, favorite = true): Promise<Page> {
 const browser = await chromium.launch();
 t.after(()=>browser.close());
 const page: Page = await browser.newPage({ viewport:{width,height:900},reducedMotion:'reduce' });
 page.setDefaultTimeout(9000);
 await page.addInitScript(fav=>{
  const place={id:'garden',name:'Tokyo Trip Garden',latitude:35.69,longitude:139.745};
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'clarity-tokyo',destination:'Tokyo, Japan',name:'Tokyo day',currency:'JPY',source:'manual',budget:0,startDate:'2027-04-26',days:[{id:'one',items:[{id:'old-stop',title:place.name,time:'09:00',category:'Outdoors',estimate:null,place}]}]}]));
  localStorage.setItem('wanderwhiz.trip.v1',JSON.stringify({currency:'JPY',currencyManual:true,saved:fav?[{id:'other',name:'Tokyo Trial Museum',kind:'attraction',latitude:35.68,longitude:139.77}]:[]}));
 },favorite);
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==new URL(base).origin)return r.abort();
  if(u.pathname==='/api/discover')return r.fulfill({json:{places:[{id:'garden',name:'Tokyo Trip Garden',latitude:35.69,longitude:139.745,kind:'park',source:'OpenStreetMap'}]}});
  if(u.pathname.startsWith('/api/'))return r.fulfill({json:{places:[],cities:[]}});
  return r.continue();
 });
 return page;
}
for (const width of [390,1280]) test('the day and replacement option come first at '+width,async (t: TestContext)=>{
 const page=await setup(t,width);
 await page.goto(base+'/trip/pip/clarity-tokyo');
 const stops=page.getByRole('list',{name:'Stops for this day'});
 await stops.waitFor();
 const first=await stops.evaluate(el=>{
  const favorites=document.querySelector('[aria-label="Saved places for this city"]');
  return Boolean(favorites && el.compareDocumentPosition(favorites)&Node.DOCUMENT_POSITION_FOLLOWING);
 });
 assert.equal(first,true);
 const before=await page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1'));
 const trigger=page.getByRole('button',{name:'Change place for Tokyo Trip Garden'});
 await trigger.focus();
 await page.keyboard.press('Enter');
 const form=page.getByRole('form',{name:'Change place',exact:true});
 await form.waitFor();
 assert.equal(await form.getByRole('combobox',{name:'Map location'}).evaluate(el=>el===document.activeElement),true);
 await form.getByRole('button',{name:'Cancel',exact:true}).focus();
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Change place for Tokyo Trip Garden');
 assert.equal(await page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1')),before);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
});
test('Explore distinguishes keeping a favorite from adding it to a day; home keeps the two final actions',async (t: TestContext)=>{
 const page=await setup(t,390,false);
 await page.goto(base);
 await page.locator('.ww-home-finale').waitFor();
 assert.equal(await page.locator('.ww-home-hero').getByRole('link',{name:'Create a trip',exact:true}).getAttribute('href'),'/trip#trip-starter');
 assert.equal(await page.locator('.ww-home-hero').getByRole('button',{name:'Plan with Pip',exact:true}).count(),1);
 assert.equal(await page.locator('.ww-home-finale').getByRole('link').count(),2);
 const hero=page.locator('.ww-home-finale');
 assert.equal(await hero.getByRole('link',{name:'User Guide',exact:true}).getAttribute('href'),'/help');
 assert.equal(await hero.getByRole('link',{name:'Start Exploring',exact:true}).getAttribute('href'),'/attractions');
 await page.goto(base+'/attractions?destination=Tokyo&lat=35.68&lng=139.76');
 await page.getByRole('region',{name:'Nearby places',exact:true}).getByRole('button',{name:/Save Tokyo Trip Garden/}).waitFor();
 await page.getByRole('button',{name:'Explore Tokyo Trip Garden',exact:true}).click();
 const details=page.getByRole('dialog',{name:'Tokyo Trip Garden',exact:true});
 await details.getByText(/lets you choose a day/).waitFor();
 await details.getByText(/keeps the place in Favorites without adding it to your plan/).waitFor();
 const actions=await details.locator('.ww-detail-actions').getByRole('button').all();
 assert.equal(await actions[0].getAttribute('aria-label'),'Add Tokyo Trip Garden to a trip');
});
