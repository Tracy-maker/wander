const {test}=require('node:test'), assert=require('node:assert/strict'),{chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Use an isolated local server.');
for(const width of [320,390,1280])test('Weather opens Pip via one clear button without sending a prompt at '+width,async t=>{
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<600,isMobile:width<600});
 let requests=0;
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_ok,fail){fail({code:1});}}}));
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(url.pathname==='/api/travel-agent'){requests++;return r.abort();}
  return url.origin===new URL(base).origin?r.continue():r.abort();
 });
 await page.goto(base+'/weather');
 const card=page.getByRole('region',{name:'Travel tips for your day'});
 const btn=card.getByRole('button',{name:'Ask Pip for travel advice',exact:true});
 await btn.waitFor();
 assert.equal(await card.getByRole('button',{name:'Open Pip',exact:true}).count(),0);
 assert.equal(await card.getByRole('button',{name:'What should I pack?'}).count(),1);
 const bounds=await btn.boundingBox(),cardSize=await card.boundingBox();
 assert.ok(bounds.height>=44);
 const promptBottom=await card.locator('.ww-chips').evaluate(el=>el.getBoundingClientRect().bottom);
 assert.ok(bounds.y-promptBottom>=14);
 const styles=await btn.evaluate(el=>{const css=getComputedStyle(el); return {background:css.backgroundColor,weight:css.fontWeight};});
 assert.equal(styles.background,'rgb(237, 244, 239)');
 assert.equal(styles.weight,'600');
 if(width<600){
  assert.ok(bounds.width>cardSize.width-65);
  const [one,two,three]=await Promise.all(['What should I pack?','Plan my day','Time in Tokyo?'].map(name=>card.getByRole('button',{name,exact:true}).boundingBox()));
  assert.ok(Math.abs(one.y-two.y)<1&&two.x>=one.x+one.width&&Math.abs(three.x-one.x)<1&&three.y>=one.y+one.height,'two prompts on the first row, third below on the left');
 }
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(width<600)await btn.tap();
 else {await btn.focus();await page.keyboard.press('Enter');}
 await page.getByRole('complementary',{name:'Pip travel assistant'}).waitFor();
 assert.equal(requests,0);
});

for(const width of [320,390,1280])test('Forecast buttons answer in Pip without scrolling or losing packing advice at '+width,async t=>{
 const browser=await chromium.launch();
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:800},hasTouch:width<600,isMobile:width<600});
 let agentRequests=0;
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/api/travel-agent'){agentRequests++;return route.abort();}
  if(url.hostname==='api.open-meteo.com')return route.fulfill({json:{
   timezone:'Australia/Melbourne',
   current:{time:'2026-12-15T08:00',temperature_2m:11,weather_code:61,apparent_temperature:8,is_day:1},
   daily:{time:['2026-12-15'],temperature_2m_max:[16],temperature_2m_min:[8],precipitation_probability_max:[70],weather_code:[61],uv_index_max:[4]}
  }});
  return url.origin===new URL(base).origin?route.continue():route.abort();
 });
 await page.goto(base+'/weather?destination=Melbourne&lat=-37.81&lng=144.96');
 const card=page.getByRole('region',{name:'Travel tips for your day'}), panel=page.getByRole('complementary',{name:'Pip travel assistant'});
 const buttons=card.locator('.ww-tip-ask');
 await buttons.first().waitFor();
 assert.equal(await buttons.count(),4);
 assert.doesNotMatch(await card.locator('.ww-tip-grid').innerText(),/↓/u);
 const advice=page.locator('.ww-advice-grid article');
 assert.equal(await advice.count(),4);
 for(let i=0;i<4;i++){
  const button=buttons.nth(i);
  await button.scrollIntoViewIfNeeded();
  const y=await page.evaluate(()=>window.scrollY);
  const text=await advice.nth(i).locator('p').innerText();
  if(width<600)await button.tap();else await button.press('Enter');
  await panel.waitFor();
  const answer=panel.locator('[data-pip-weather-answer]').last();
  await answer.waitFor();
  assert.equal((await answer.innerText()).replace(/^Pip:\s*/,''),text);
  assert.equal(await answer.evaluate(el=>el===document.activeElement),true,'Pip focuses the answer, not the textbox');
  assert.ok(Math.abs((await page.evaluate(()=>window.scrollY))-y)<=1,'the page does not scroll to the advice cards');
  assert.equal(await page.getByRole('heading',{name:'Dress and pack for your day'}).isVisible(),true);
  await panel.getByRole('button',{name:'Minimise Pip'}).click();
  assert.equal(await button.evaluate(el=>el===document.activeElement),true);
 }
 assert.equal(agentRequests,0,'loaded forecast works even when the chat provider is unavailable');
});
