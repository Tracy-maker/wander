const {installArtworkFixture}=require('./fixtures/artwork-fixture.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required');

test('compact Pip keeps separate finger drag and tap interactions',async()=>{
 const browser=await chromium.launch();try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});await installArtworkFixture(page);
  await page.goto(base);
  const launcher=page.getByRole('button',{name:'Ask Pip',exact:true});
  const mascot=launcher.locator('svg image');
  assert.equal(await mascot.getAttribute('href'),'/guide/pip-storybook-blue.webp');
  assert.deepEqual(await mascot.evaluate(async node=>{const img=new Image();img.src=node.getAttribute('href');await img.decode();return [img.naturalWidth,img.naturalHeight];}),[192,142],'the actual launcher loads the same modern Pip graphic used in the guide');
  const before=await launcher.boundingBox();
  assert.ok(before&&before.width>=44&&before.width<=58);
  const cdp=await page.context().newCDPSession(page);
  const mid={x:before.x+before.width/2,y:before.y+before.height/2};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[mid]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:mid.x-75,y:mid.y+130}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.waitForFunction(({x,y})=>{const rect=document.querySelector('.pip-launch-float')?.getBoundingClientRect();return rect&&rect.x<x-45&&rect.y>y+90;},{x:before.x,y:before.y});
  const after=await launcher.boundingBox();
  assert.ok(after.x<before.x-45&&after.y>before.y+90);
  assert.equal(await page.getByRole('complementary',{name:'Pip travel assistant'}).count(),0);
  await launcher.tap();
  const panel=page.getByRole('complementary',{name:'Pip travel assistant'});
  await panel.waitFor();
  assert.equal(await panel.locator('.pip-panel-name svg image').getAttribute('href'),'/guide/pip-storybook-blue.webp');
  await panel.getByRole('button',{name:'Minimise Pip'}).click();
  await launcher.press('Enter');
  await panel.waitFor();
 }finally{await browser.close();}
});

test('mobile currency shows full codes and My Trip leads with creation',async()=>{
 const browser=await chromium.launch();try{
  const page=await browser.newPage({viewport:{width:360,height:820},hasTouch:true});await installArtworkFixture(page);
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_,fail)=>fail({code:1})}}));
  await page.goto(base+'/currency');
  const usd=page.getByRole('button',{name:/^To USD/});
  assert.equal(await usd.locator('strong').innerText(),'USD');
  assert.equal(await usd.locator('.ww-currency-trigger-name').isVisible(),true);
  assert.ok(await usd.locator('.ww-currency-trigger-name').evaluate(el=>el.parentElement.scrollWidth<=el.parentElement.clientWidth+1),'full currency label fits its expanded mobile field');
  assert.ok(await usd.locator('strong').evaluate(el=>el.parentElement.scrollWidth<=el.parentElement.clientWidth));
  await usd.click();
  await page.getByRole('searchbox',{name:'Search to currencies'}).fill('USD');
  await page.getByRole('button',{name:/^USD.*US Dollar/}).waitFor();
  await page.goto(base+'/trip');
  const create=page.getByRole('link',{name:'Make a trip',exact:true});
  const nav=page.getByRole('navigation',{name:'My Trip sections'});
  assert.equal(await nav.getByRole('link',{name:'My Journeys',exact:true}).getAttribute('aria-current'),'page');
  assert.ok((await create.boundingBox()).y < page.viewportSize().height);
  await create.click();
  await page.waitForURL('**/trip#trip-starter');
  await page.getByRole('combobox',{name:/destination/i}).waitFor();
 }finally{await browser.close();}
});


for(const width of [390,1024,1440])test('Pip floating character stays transparent and labelled at '+width,async()=>{
 const browser=await chromium.launch();
 try{
  const touch=width===390, page=await browser.newPage({viewport:{width,height:844},hasTouch:touch,isMobile:touch,reducedMotion:'reduce'});
  await installArtworkFixture(page);
  await page.addInitScript(()=>localStorage.setItem('wanderwhiz.pip.greetings','off'));
  await page.goto(base);
  const launcher=page.getByRole('button',{name:'Ask Pip',exact:true});
  await launcher.waitFor();
  const visual=await launcher.evaluate(el=>{
   const style=getComputedStyle(el),tip=getComputedStyle(el,'::after');
   return {background:style.backgroundColor,border:style.borderTopWidth,shadow:style.boxShadow,caption:el.textContent,tooltip:tip.visibility,svgWidth:el.querySelector('svg').getBoundingClientRect().width};
  });
  assert.deepEqual(visual,{background:'rgba(0, 0, 0, 0)',border:'0px',shadow:'none',caption:'',tooltip:'hidden',svgWidth:touch?49:70});
  assert.equal(await launcher.locator('svg image').getAttribute('href'),'/guide/pip-storybook-blue.webp');
  const rect=await launcher.boundingBox();assert.equal(rect.width,touch?54:76);
  if(!touch){await launcher.hover();assert.equal(await launcher.evaluate(el=>getComputedStyle(el,'::after').visibility),'visible');}
  await launcher.focus();await launcher.press('ArrowLeft');
  assert.equal(await launcher.evaluate(el=>getComputedStyle(el,'::after').visibility),'visible');
  await launcher.press('Enter');
  const panel=page.getByRole('complementary',{name:'Pip travel assistant'});await panel.waitFor();
  await page.keyboard.press('Escape');await launcher.waitFor();
  assert.equal(await launcher.evaluate(el=>el===document.activeElement),true);
 }finally{await browser.close();}
});
