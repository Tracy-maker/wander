const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base).origin;
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Use an isolated local server.');
for(const [route,label,selector] of [
 ['/attractions','City or coordinates','ul li button'],
 ['/weather','City or coordinates','.ww-results button'],
 ['/time','Find a clock city','.ww-city-result']
])test(route+' clears obsolete city choices as the input changes',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:840},hasTouch:true});
 page.setDefaultTimeout(6500);
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(_ok,fail){fail({code:1});}}}));
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='geocoding-api.open-meteo.com'){
   const name=u.searchParams.get('name');
   return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{results:[
    {name:name+' North',latitude:50,longitude:9,country:'Germany',country_code:'DE',timezone:'Europe/Berlin'},
    {name:name+' South',latitude:48,longitude:11,country:'Germany',country_code:'DE',timezone:'Europe/Berlin'}]}});
  }
  return u.origin===origin?r.continue():r.abort();
 });
 await page.goto(base+route);
 const input=page.getByLabel(label,{exact:true}),old=page.locator(selector).filter({hasText:'Fixture Vale North'});
 await input.fill('Fixture Vale');await input.press('Enter');await old.waitFor();
 await input.fill('Fixture Bay');assert.equal(await old.count(),0);
 await input.press('Enter');
 await page.locator(selector).filter({hasText:'Fixture Bay North'}).waitFor();
});
