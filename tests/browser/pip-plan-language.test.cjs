const test=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname));

test('Pip normally says trip plan, but may mirror a word the traveler typed',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.origin!==new URL(base).origin)return r.abort();
  if(url.pathname==='/api/travel-agent')return r.fulfill({json:{answer:'Your **itinerary** is simple. I can compare two itineraries.'}});
  return r.continue();
 });
 await page.goto(base+'/trip');
 await page.getByRole('button',{name:'Ask Pip',exact:true}).click();
 const pip=page.getByRole('complementary',{name:'Pip travel assistant'});
 await pip.getByRole('button',{name:'Plan my trip',exact:true}).waitFor();
 const input=pip.getByRole('textbox',{name:'Ask Pip'});
 await input.fill('Tell me something about light packing.');
 await pip.getByRole('button',{name:'Send',exact:true}).click();
 await pip.getByText('trip plan',{exact:true}).waitFor();
 assert.match(await pip.innerText(),/compare two trip plans/);
 assert.doesNotMatch(await pip.innerText(),/itinerar(?:y|ies)/i);
 await input.fill('Can we call that an itinerary?');
 await pip.getByRole('button',{name:'Send',exact:true}).click();
 await pip.getByText('itinerary',{exact:true}).waitFor();
 assert.match(await pip.innerText(),/compare two itineraries/);
});
