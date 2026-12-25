const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests must run against a local server.');

test('footer privacy notice explains backup and removal without sign-in',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:360,height:850}});
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
 await page.goto(base);
 const footer=page.getByRole('contentinfo');
 await footer.getByText(require('../../src/app/release.ts').releaseLabel,{exact:true}).waitFor();
 const about=footer.getByRole('button',{name:'About WanderWhiz',exact:true});
 const homeURL=page.url();
 await about.click();
 const dialog=page.getByRole('dialog',{name:'About WanderWhiz',exact:true});
 await dialog.waitFor();
 assert.equal(page.url(),homeURL);
 await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Close About WanderWhiz');
 const author=dialog.getByRole('link',{name:'RZ portfolio: WanderWhiz case study',exact:true});
 assert.match(await author.innerText(),/RZ portfolio/);
 assert.equal(await author.getAttribute('href'),'https://yix-projects-collection.vercel.app/projects#project-wander');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await dialog.getByRole('button',{name:'Close About WanderWhiz'}).click();
 await dialog.waitFor({state:'hidden'});
 assert.equal(await about.evaluate(button=>document.activeElement===button),true);
 await footer.getByRole('link',{name:'Weather: Open-Meteo',exact:true}).waitFor();
 assert.equal(await footer.getByRole('link',{name:'Location data: GeoNames',exact:true}).getAttribute('href'),'https://www.geonames.org/');
 await footer.getByRole('link',{name:'© OpenStreetMap contributors',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Meet your travel buddy',exact:true}).count(),0);
 await page.getByRole('button',{name:'Ask Pip',exact:true}).waitFor();
 assert.equal(await footer.locator('a[href$="/issues"]').count(),0);
 await footer.getByRole('link',{name:'Report a security issue',exact:true}).waitFor();
 await footer.getByRole('link',{name:'Data Privacy Notice',exact:true}).click();
 await page.waitForURL('**/privacy');
 await page.getByRole('heading',{name:'Data Privacy Notice',exact:true}).waitFor();
 await page.getByText(/Signing in does not upload your trips or spending/).waitFor();
 await page.getByText(/we save a private online copy/).waitFor();
 await page.getByText(/We don’t include Pip chats, passwords, your live location/).waitFor();
 await page.getByRole('heading',{name:'How do I remove a copy?'}).waitFor();
 await page.getByRole('heading',{name:'What stays on this device?'}).waitFor();
 await page.getByRole('heading',{name:'What goes online?'}).waitFor();
 const counts=page.getByRole('checkbox',{name:/Keep anonymous action counts/});
 assert.equal(await counts.isChecked(),false);
 await page.getByRole('button',{name:'Got it',exact:true}).click();
 await page.getByRole('status').filter({hasText:'Thanks for taking a moment'}).waitFor();
 assert.equal(await counts.isChecked(),false);
 await page.reload();
 await page.getByRole('button',{name:'Read',exact:true}).waitFor();
 assert.equal(await counts.isChecked(),false);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

test('device travel clear needs confirmation and preserves unrelated browser data',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:360,height:850}});
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.addInitScript(()=>{
  if(sessionStorage.getItem('clear-travel-fixture'))return;
  sessionStorage.setItem('clear-travel-fixture','seeded');
  localStorage.setItem('wander.pip.itineraries.v1','[{"id":"demo"}]');
  localStorage.setItem('wander.trip.lifecycle.v1.demo','{"note":"fake note"}');
  localStorage.setItem('wander.trip.explore-day.v1.demo','day-2');
  sessionStorage.setItem('wander.trip.map-city.v1.demo','Tokyo');
  localStorage.setItem('wanderwhiz.pip.v2','{"dock":"right"}');
  localStorage.setItem('unrelated','leave-me');
 });
 await page.goto(base+'/privacy');
 const open=page.getByRole('button',{name:'Clear travel data on this device',exact:true});
 const panel=page.getByRole('group',{name:'Clear saved travel data from this browser?',exact:true});
 const exists=()=>page.evaluate(()=>localStorage.getItem('wander.pip.itineraries.v1'));
 await open.click();
 await panel.getByText(/Cloud copies, other devices and downloaded files are not deleted/).waitFor();
 await panel.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.equal(await exists(),'[{"id":"demo"}]');
 await open.click();
 await panel.getByRole('button',{name:'Clear this browser',exact:true}).click();
 await page.getByRole('status').filter({hasText:'Travel data cleared from this browser.'}).waitFor();
 const data=await page.evaluate(()=>({
  trips:localStorage.getItem('wander.pip.itineraries.v1'),note:localStorage.getItem('wander.trip.lifecycle.v1.demo'),
  day:localStorage.getItem('wander.trip.explore-day.v1.demo'),map:sessionStorage.getItem('wander.trip.map-city.v1.demo'),
  unrelated:localStorage.getItem('unrelated'),pip:localStorage.getItem('wanderwhiz.pip.v2')
 }));
 assert.deepEqual([data.trips,data.note,data.day,data.map],[null,null,null,null]);
 assert.equal(data.unrelated,'leave-me');
 assert.ok(data.pip);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

test('the existing About deep link opens the dialog over User Guide and clears on close',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:850}});
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
 await page.goto(base+'/help#about-wanderwhiz');
 const dialog=page.getByRole('dialog',{name:'About WanderWhiz',exact:true});
 await dialog.waitFor();
 await page.keyboard.press('Escape');
 await dialog.waitFor({state:'hidden'});
 await page.waitForURL('**/help');
 await page.getByRole('heading',{name:'Plan your first trip.',exact:true}).waitFor();
});

for(const width of [360,1280])test('usage counts stay compact and can be downloaded and cleared at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850},acceptDownloads:true});
 await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
 await page.goto(base+'/privacy');
 const panel=page.getByRole('region',{name:'Usage counts',exact:true});
 const toggle=panel.getByRole('checkbox',{name:'Keep anonymous action counts on this device'});
 assert.equal(await toggle.isChecked(),false);
 assert.equal(await panel.locator('dl').count(),0);
 await toggle.check();
 const values=panel.locator('dd');
 assert.deepEqual(await values.allTextContents(),['0','0','0','0']);
 await page.evaluate(()=>{
  localStorage.setItem('wanderwhiz.local-usage-counts.v1','{"manual_plan_created":3}');
  window.dispatchEvent(new Event('wander-local-usage-changed'));
 });
 await panel.getByText('3',{exact:true}).waitFor();
 const [download]=await Promise.all([page.waitForEvent('download'),panel.getByRole('button',{name:'Download counts'}).click()]);
 assert.equal(download.suggestedFilename(),'wanderwhiz-action-counts.json');
 const file=await download.createReadStream();const chunks=[];
 for await(const chunk of file)chunks.push(chunk);
 assert.deepEqual(JSON.parse(Buffer.concat(chunks).toString()),{schema:1,counts:{manual_plan_created:3}});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(process.env.USAGE_SCREENSHOTS==='1')await panel.screenshot({path:'/tmp/wander-usage-'+width+'.png'});
 await toggle.uncheck();
 await panel.getByRole('status').getByText(/Local counts were deleted/).waitFor();
 assert.equal(await panel.locator('dl').count(),0);
 assert.equal(await page.evaluate(()=>localStorage.getItem('wanderwhiz.local-usage-counts.v1')),null);
});


for(const width of [390,1280])test('security reporting page provides private no-account contact and preserves privacy navigation at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850}});
 let externalRequests=0;await page.route('**/*',route=>{if(new URL(route.request().url()).origin===new URL(base).origin)return route.continue();++externalRequests;return route.abort();});
 await page.goto(base+'/privacy');
 await page.getByRole('heading',{name:'Data Privacy Notice',exact:true}).waitFor();
 await page.getByRole('heading',{name:'Location and browser permission',exact:true}).waitFor();
 await page.getByText(/may request your location when opened/).waitFor();
 await page.getByRole('button',{name:'Download device copy',exact:true}).waitFor();
 const footer=page.getByRole('contentinfo'),link=footer.getByRole('link',{name:'Report a security issue',exact:true});
 assert.equal(await link.getAttribute('href'),'/security');await link.focus();await page.keyboard.press('Enter');await page.waitForURL('**/security');
 const h1=page.getByRole('heading',{name:'Report a security issue',exact:true});await h1.waitFor();
 await page.waitForFunction(()=>document.activeElement?.textContent==='Report a security issue');
 await page.waitForFunction(()=>document.title==='Report a security issue | WanderWhiz');
 const form=page.getByRole('link',{name:'Open private contact form',exact:true});assert.equal(await form.getAttribute('href'),'https://yix-projects-collection.vercel.app/contact');
 await page.getByText(/Please let us know so we can look into it/).waitFor();
 assert.doesNotMatch(await page.locator('main').innerText(),/GitHub|maintainer|API keys|session cookies|Formspree/i);
 assert.doesNotMatch(await page.locator('meta[name=description]').getAttribute('content'),/GitHub/i);
 await page.getByText(/don’t include passwords, security codes, payment details/).waitFor();
 await page.getByText(/form opens on a separate website/).waitFor();
 await page.getByText(/Start your message with/).waitFor();
 assert.ok(await form.evaluate(el=>el.getBoundingClientRect().height>=44));
 assert.equal(await page.locator('main form').count(),0);assert.equal(await page.locator('main a[href^="mailto:"]').count(),0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.goto(base+'/security');await h1.waitFor();await page.waitForFunction(()=>document.title==='Report a security issue | WanderWhiz');
 await page.locator('main').getByRole('link',{name:'Data Privacy Notice',exact:true}).click();await page.waitForURL('**/privacy');
 await page.getByRole('button',{name:'Clear travel data on this device',exact:true}).waitFor();
 assert.doesNotMatch(await page.locator('main').innerText(),/GitHub account/i);
 await page.getByRole('checkbox',{name:/Keep anonymous action counts/}).waitFor();
 // No report is sent, and external resources are intercepted before network.
 assert.equal(await page.locator('main form[action*="formspree"]').count(),0);
});
