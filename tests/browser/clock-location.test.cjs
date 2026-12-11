const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');

for(const [timezoneId,localTime] of [['Australia/Sydney','11:00:00'],['America/Phoenix','17:00:00']]){
 test('World clock uses the device time without inventing a city in '+timezoneId,async()=>{
  const browser=await chromium.launch();
  try{
   const page=await browser.newPage({timezoneId});
   const forecasts=[];
   await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/v1/forecast'){
     forecasts.push(url.searchParams.get('latitude'));
     return route.abort();
    }
    return url.origin===new URL(base).origin?route.continue():route.abort();
   });
   await page.clock.setFixedTime(new Date('2026-12-06T00:00:00Z'));
   await page.goto(base+'/time');
   const board=page.getByRole('region',{name:'My city clocks'});
   const local=board.getByRole('article',{name:'Device local time'});
   await local.waitFor();
   assert.equal(await local.locator('strong').textContent(),localTime);
   assert.equal(await page.locator('.ww-local strong').textContent(),localTime);
   assert.equal(await board.getByRole('button',{name:'Melbourne',exact:true}).count(),0);
   assert.equal(await board.getByRole('button',{name:'Sydney',exact:true}).count(),0);
   assert.ok(!forecasts.some(lat=>['-37.8136','-33.8688'].includes(lat)));
   await page.getByLabel('Find a clock city').fill('Sydney');
   await page.getByRole('button',{name:'Find city'}).click();
   await page.getByRole('button',{name:'Set as home'}).click();
   await board.locator('.ww-saved-home').getByRole('button',{name:'Sydney',exact:true}).waitFor();
   await page.reload();
   await board.locator('.ww-saved-home').getByRole('button',{name:'Sydney',exact:true}).waitFor();
   await board.getByRole('button',{name:'Use local time'}).click();
   await local.waitFor();
   await page.reload();
   await local.waitFor();
   assert.equal(await local.locator('strong').textContent(),localTime);
   await board.getByRole('button',{name:'Remove Tokyo'}).waitFor();
  }finally{await browser.close();}
 });
}
