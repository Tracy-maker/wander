const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const city={name:'Paris, France',country:'FR',zone:'Europe/Paris',lat:48.8566,lng:2.3522};
const places=[
 ['Louvre',48.8606,2.3376],['Notre-Dame',48.853,2.3499],['Sainte-Chapelle',48.8554,2.345],
 ['Arc de Triomphe',48.8738,2.295],['Imported district',48.855,2.34],['Panthéon',48.8462,2.346],
 ['Musée d’Orsay',48.86,2.3266],['Unconfirmed stop',48.857,2.34],['Tuileries Garden',48.863,2.327],
];
const items=places.map(([name,latitude,longitude],i)=>({id:'stop-'+i,title:i===4?'[[Paris/Imported district#Q123':name,time:['09:00','10:30','11:30','','','14:30','16:00','','18:00'][i],category:'Sightseeing',estimate:null,...(i===7?{}:{place:{id:'attraction:wiki:'+i,name,latitude,longitude}})}));
const image=(i)=>'https://upload.wikimedia.org/wikipedia/commons/fixture-'+i+'.svg';
const credit=i=>({url:image(i),source:'https://commons.wikimedia.org/wiki/File:Fixture-'+i+'.svg',author:'Fixture photographer',license:'CC BY-SA 4.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/'});
const guide=places.map(([name,latitude,longitude],i)=>({id:i===1?'way/123':'wiki:'+i,name,latitude:i===3?43.2:latitude,longitude,guidePhoto:i===6?{...credit(i),url:'https://wrong.example/fixture.svg'}:credit(i)}));
const fixtureImage='<svg xmlns="http://www.w3.org/2000/svg" width="224" height="144"><rect width="224" height="144" fill="#dce8df"/><path d="M0 115L72 45L131 100L166 62L224 115V144H0Z" fill="#70918b"/><text x="112" y="136" text-anchor="middle" fill="#103b3e" font-size="15">Photo fixture</text></svg>';
for(const [width,height] of [[390,844],[768,1024],[1440,900]])test('itinerary shows only exact licensed photos with compact right rail at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<1000,reducedMotion:'reduce'});
 page.setDefaultTimeout(7000);
 let feeds=0;const images=[];
 await page.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='upload.wikimedia.org'){
   images.push(u.href);
   return u.href===image(5)?r.fulfill({status:404,body:''}):r.fulfill({contentType:'image/svg+xml',body:fixtureImage});
  }
  if(u.origin!==base.origin)return r.abort();
  if(u.pathname==='/api/city-guide'&&u.searchParams.get('mode')==='attractions'){
   feeds++;assert.match(u.searchParams.get('city'),/^Paris/);
   assert.equal(u.searchParams.get('lat'),String(city.lat));assert.equal(u.searchParams.get('lng'),String(city.lng));
   assert.equal([...u.searchParams.keys()].sort().join(','),'city,lat,lng,mode');
   return r.fulfill({json:{places:guide}});
  }
  if(u.pathname.startsWith('/api/'))return r.fulfill({status:503,json:{}});
  return r.continue();
 });
 await page.addInitScript(({city,items})=>{
  const startDate=new Date(Date.now()+86400000*40).toISOString().slice(0,10);
  localStorage.setItem('wander.pip.itineraries.v1',JSON.stringify([{id:'photos-fixture',name:'Paris fixture',destination:'Paris, France',destinationCity:city,startDate,currency:'EUR',budget:500,source:'manual',days:[{id:'d1',items},{id:'d2',items:[{...items[0],id:'day2-louvre'}]}]}]));
 },{city,items});
 await page.goto(base.origin+'/trip/pip/photos-fixture');const schedule=page.getByRole('region',{name:'Schedule',exact:true});
 await schedule.waitFor();
 const read=()=>page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1'));
 const saved=await read();
 const row=id=>schedule.locator('#ww-trip-stop-'+id);
 await row('stop-0').locator('img').waitFor();
 await row('stop-1').locator('img').waitFor();
 await row('stop-5').scrollIntoViewIfNeeded();await page.waitForFunction(()=>!document.querySelector('#ww-trip-stop-stop-5 .ww-itinerary-photo'));
 assert.ok(images.includes(image(5)),'broken image was requested and removed');
 for(const i of [3,4,5,6,7])assert.equal(await row('stop-'+i).locator('.ww-itinerary-photo').count(),0,'unmatched/missing/malformed/failed stop '+i+' has no placeholder');
 await row('stop-2').locator('img').waitFor();
 await row('stop-8').locator('img').waitFor();
 assert.equal(await schedule.locator('.ww-itinerary-photo').count(),4);
 assert.equal(await schedule.locator('.ww-stop-options:visible').count(),9);
 // No persistent text/caption or extra line; attribution is fully discoverable
 // on the same photo via pointer, touch or keyboard.
 assert.equal(await schedule.locator('.ww-itinerary-photo figcaption').count(),0);
 assert.ok(await schedule.locator('.ww-itinerary-photo summary').evaluateAll(nodes=>nodes.every(node=>node.textContent.trim()==='')));
 assert.equal(await schedule.getByRole('group',{name:'Photo attribution'}).count(),0);
 const info=row('stop-0').getByLabel('Photo information for Louvre',{exact:true});
 await info.click();
 const attribution=row('stop-0').getByRole('group',{name:'Photo attribution'});
 await attribution.getByText('Fixture photographer',{exact:true}).waitFor();
 assert.equal(await attribution.getByRole('link',{name:'CC BY-SA 4.0'}).getAttribute('href'),credit(0).licenseUrl);
 assert.equal(await attribution.getByRole('link',{name:'Original photo and attribution'}).getAttribute('href'),credit(0).source);
 const popover=await attribution.boundingBox();
 assert.ok(popover.x>=0&&popover.x+popover.width<=width+1,JSON.stringify(popover));
 await info.press('Escape');await attribution.waitFor({state:'hidden'});
 await info.focus();await info.press('Enter');await attribution.waitFor();
 await info.press('Escape');await attribution.waitFor({state:'hidden'});
 const askPip=page.getByRole('button',{name:'Ask Pip',exact:true});
 assert.ok(await askPip.isVisible());
 assert.equal(await askPip.evaluate(el=>getComputedStyle(el).textDecorationLine),'none');
 assert.ok(await row('stop-0').locator('img').evaluate(img=>img.complete&&img.naturalWidth>0));
 const geometry=await row('stop-0').evaluate(el=>{
  const a=el.querySelector('.ww-trip-stop-copy').getBoundingClientRect(),b=el.querySelector('.ww-itinerary-photo').getBoundingClientRect(),c=el.getBoundingClientRect();
  return {copyRight:a.right,photoLeft:b.left,photoRight:b.right,rowRight:c.right,photoWidth:b.width};
 });
 assert.ok(geometry.photoLeft>=geometry.copyRight-1&&geometry.photoRight<=geometry.rowRight+1,JSON.stringify(geometry));
 assert.ok(geometry.photoWidth<=112&&geometry.photoWidth>=64);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(process.env.ITINERARY_PHOTO_PROOF){await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:process.env.ITINERARY_PHOTO_PROOF+'/itinerary-photo-'+width+'.png',fullPage:true,animations:'disabled'});}
 await page.locator('.ww-trip-date-tab:visible').last().click();await row('day2-louvre').locator('img').waitFor();
 await page.locator('.ww-trip-date-tab:visible').first().click();await row('stop-0').locator('img').waitFor();
 assert.equal(feeds,1,'switching days reuses the one city feed');
 assert.equal(await read(),saved,'supplementary photos never change stored itinerary');
});
