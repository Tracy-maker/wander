const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname),'Security fixture is local only');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/T54AAAAASUVORK5CYII=','base64');
test('untrusted listing remains textual and unsafe photo license cannot become a clickable link',async()=>{
 const browser=await chromium.launch({executablePath:process.env.TEST_CHROMIUM_EXECUTABLE});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:880}});
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:(_ok,err)=>err({code:1})}}));
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.pathname==='/api/discover')return route.fulfill({json:{places:u.searchParams.get('category')==='lodging'?[{
    id:'fixture-stay',kind:'hotel',name:'Fixture stay <b>local text</b>',latitude:48.8566,longitude:2.3522,rating:null,source:'OpenStreetMap',
    guidePhoto:{url:'https://fixture.invalid/photo.png',source:'https://fixture.invalid/credit',author:'Fixture photographer',license:'CC BY 4.0',licenseUrl:'javascript:void(0)'},
    website:'data:text/html,fixture'
   }]:[]}});
   if(u.hostname==='fixture.invalid'&&u.pathname==='/photo.png')return route.fulfill({body:png,contentType:'image/png'});
   if(u.origin===new URL(base).origin&&!u.pathname.startsWith('/api/'))return route.continue();
   return route.abort();
  });
  await page.goto(base+'/attractions');
  await page.getByRole('button',{name:'Search for a city',exact:true}).click();
  await page.getByLabel('City or coordinates').fill('48.8566, 2.3522');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.getByRole('region',{name:'Nearby places'}).waitFor();
  await page.getByRole('button',{name:'Stays',exact:true}).click();
  const card=page.getByRole('article').filter({has:page.getByRole('heading',{name:'Fixture stay <b>local text</b>',exact:true})});
  await card.waitFor();
  await card.getByText('CC BY 4.0',{exact:false}).waitFor();
  assert.equal(await card.locator('h3 b').count(),0);
  assert.equal(await card.getByRole('link',{name:'Fixture photographer'}).getAttribute('href'),'https://fixture.invalid/credit');
  assert.equal(await card.getByRole('link',{name:'CC BY 4.0'}).count(),0);
  assert.equal(await card.locator('a[href^="javascript:"],a[href^="data:"]').count(),0);
  await card.getByRole('button',{name:'Explore Fixture stay <b>local text</b>',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Fixture stay <b>local text</b>'});
  await dialog.waitFor();
  await dialog.getByText('CC BY 4.0',{exact:false}).waitFor();
  assert.equal(await dialog.locator('h2 b,a[href^="javascript:"],a[href^="data:"]').count(),0);
  assert.equal(await dialog.getByRole('link',{name:'CC BY 4.0'}).count(),0);
 }finally{await browser.close();}
});
