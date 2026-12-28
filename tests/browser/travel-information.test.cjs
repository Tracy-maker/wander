const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base).origin;
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required');

const topics=[
 ['Data Sources','/data-sources',['Places and maps','Walking, driving and public transport','Events and holidays','Weather, time and currency','Pip, planning and What If'],[/Geoapify/,/partially verified route is not a complete day’s total/,/rule-based estimate is not an official confirmation/,/not bank or card quotes/,/no worldwide coverage/]],
 ['Price Transparency','/price-transparency',['What you paid','Budget and estimates','Published prices, fares and bookings','Currencies and exchange rates'],[/actual expenses you enter/,/unknown, not free or zero/,/per night or for the whole stay/,/no rate is invented/]],
 ['Terms of Use','/terms',['Using WanderWhiz','Check the details before you travel','Your account and records','Fair use and third-party information','Questions and concerns'],[/Draft for owner and legal review, not adopted terms/,/No acceptance or consent is requested/,/not a booking or a binding quote/]],
];
for(const width of [320,390,1280])test('footer transparency links reach actual responsive pages at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'});
 const pageErrors=[],apiCalls=[];page.on('pageerror',e=>pageErrors.push(e.message));
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname.startsWith('/api/')){apiCalls.push(u.pathname);return r.fulfill({status:503,json:{}});}return r.continue();});
 await page.goto(base+'/maintenance');
 const footer=page.getByRole('contentinfo');
 const nav=footer.getByRole('navigation',{name:'Help and policies'}),info=footer.getByRole('navigation',{name:'Travel information'});
 await footer.getByRole('link',{name:'Weather: Open-Meteo',exact:true}).waitFor();
 assert.deepEqual(await nav.getByRole('link').allTextContents(),['User Guide','Data Privacy Notice','Report a security issue']);
 assert.deepEqual(await info.getByRole('link').allTextContents(),['Data Sources','Price Transparency','Terms of Use']);
 for(const [name,path,headers,texts] of topics){
  const link=info.getByRole('link',{name,exact:true});
  assert.equal(await link.getAttribute('href'),path);
  await link.click();await page.waitForURL('**'+path);
  const main=page.locator('main').filter({has:page.getByRole('heading',{level:1,name,exact:true})});
  await main.waitFor();await page.waitForFunction(title=>document.title===title+' | WanderWhiz',name);
  for(const title of headers)await main.getByRole('heading',{name:title,exact:true}).waitFor();
  const content=await main.innerText();
  for(const text of texts)assert.match(content,text);
  assert.equal(await main.locator('form,input[type="checkbox"],button').count(),0,'informational page must not request acceptance or write data');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' horizontal overflow');
  assert.ok(await main.evaluate(el=>el.scrollWidth<=el.clientWidth+1),name+' content overflow');
  await page.reload();await main.getByRole('heading',{name,exact:true}).waitFor();
 }
 // Existing privacy, private reporting and User Guide remain discoverable.
 await nav.getByRole('link',{name:'Report a security issue',exact:true}).click();await page.waitForURL('**/security');
 await page.getByRole('heading',{name:'Protecting your travel records',exact:true}).waitFor();
 await page.getByRole('link',{name:'Open private contact form',exact:true}).waitFor();
 await page.locator('main').getByRole('link',{name:'Data Privacy Notice',exact:true}).click();await page.waitForURL('**/privacy');
 await page.getByRole('button',{name:'Download device copy',exact:true}).waitFor();
 await page.getByRole('button',{name:'Clear travel data on this device',exact:true}).waitFor();
 await nav.getByRole('link',{name:'User Guide',exact:true}).click();await page.waitForURL('**/help');
 await page.getByRole('heading',{name:'Plan your first trip.',exact:true}).waitFor();
 assert.deepEqual(apiCalls,[],'informational navigation does not call travel providers');
 assert.deepEqual(pageErrors,[]);
});
