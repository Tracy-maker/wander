const {firebaseVisual}=require('./fixtures/firebase-visual.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=new URL(process.env.TEST_APP_URL||'http://127.0.0.1:8787');
if(!['127.0.0.1','localhost'].includes(base.hostname))throw Error('Loopback only.');

test('the real World Clock map and live city readout change together at phone, tablet and desktop sizes',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 for(const width of [320,834,1440]){
  const page=await browser.newPage({viewport:{width,height:950},reducedMotion:'reduce'});
  await page.clock.setFixedTime(new Date('2026-06-21T12:00:00Z'));
  await page.route('**/*',r=>firebaseVisual(r)||(new URL(r.request().url()).origin===base.origin?r.continue():r.abort()));
  const photos=['day','night'].map(kind=>page.waitForResponse(r=>r.url().endsWith('/visuals/earth/'+kind+'.webp')&&r.ok()));
  await page.goto(new URL('/time',base).href);
  await Promise.all(photos);
  const stage=page.locator('.ww-solar-observatory');
  await stage.getByRole('heading',{name:'World Clock',exact:true}).waitFor();
  const board=page.getByRole('region',{name:'My city clocks'});
  const map=stage.getByRole('group',{name:/World map with approximate daylight/});
  assert.ok((await map.boundingBox()).y<(await board.boundingBox()).y,'the real daylight map comes before saved clocks');
  assert.equal(await stage.getAttribute('data-clock-phase'),'local');
  const controls=stage.getByRole('navigation',{name:'Quick world clocks'});
  await controls.getByRole('button',{name:'London'}).click();
  assert.equal(await stage.getAttribute('data-clock-phase'),'day');
  assert.equal(await stage.locator('.ww-solar-time').innerText(),'13:00:00');
  const tokyo=map.getByRole('button',{name:/Tokyo 21:00:00/});
  await tokyo.press('Enter');
  assert.equal(await stage.getAttribute('data-clock-phase'),'night');
  assert.equal(await tokyo.getAttribute('aria-pressed'),'true');
  assert.equal(await stage.locator('.ww-solar-time').innerText(),'21:00:00');
  assert.equal(await controls.getByRole('button',{name:'Tokyo'}).getAttribute('aria-pressed'),'true');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(process.env.SOLAR_CLOCK_SCREENSHOTS)await stage.screenshot({path:process.env.SOLAR_CLOCK_SCREENSHOTS+'/world-clock-night-'+width+'.png'});
  await controls.getByRole('button',{name:'London'}).click();
  if(process.env.SOLAR_CLOCK_SCREENSHOTS)await stage.screenshot({path:process.env.SOLAR_CLOCK_SCREENSHOTS+'/world-clock-day-'+width+'.png'});
  await page.close();
 }
});
