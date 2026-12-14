const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Use an isolated local server.');
const stations=[
 ['Weather','weather','/weather'],['Explore','explore','/attractions'],['Events','events','/events'],
 ['My Trip','trip','/trip'],['Currency','currency','/currency']
];
for(const width of [320,390,768,1280])test('all Quick Start stops keep the modern art and respect reduced motion at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce',isMobile:width<700,hasTouch:width<700});
 page.setDefaultTimeout(8000);
 const requests=[];
 page.on('request',r=>requests.push(new URL(r.url()).pathname));
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.goto(base+'/help');
 const actions=page.locator('.ww-first-trip-actions');
 const travelLink=actions.getByRole('link',{name:'Make a trip instead',exact:true}), tips=page.locator('.ww-first-trip-guide ol');
 assert.equal(await travelLink.getAttribute('href'),'/trip#trip-starter');
 const [actionBox, tipsBox]=await Promise.all([actions.boundingBox(),tips.boundingBox()]);
 assert.ok(actionBox&&tipsBox&&actionBox.y+actionBox.height<=tipsBox.y,'go straight to a feature without scrolling past the tips');
 const trail=page.getByRole('region',{name:'The island trail'});
 const nav=trail.getByRole('navigation',{name:'Journey stops'});
 let originalGirlSize=null;
 for(const [i,[name,image,target]] of stations.entries()){
  const button=nav.getByRole('button',{name,exact:true});
  if(width<700)await button.tap();else await button.click();
  await page.waitForFunction(index=>document.querySelector('.ww-scene-field')?.dataset.scene===String(index+1)&&document.querySelector('.ww-journey-story')?.dataset.phase==='landed',i);
  const art=trail.locator('.ww-scene-field'),scene=art.locator('.ww-scene-single'),girl=art.locator('.ww-scene-traveler-art');
  assert.equal(await scene.getAttribute('src'),'/guide/coast-'+image+'.webp');
  await scene.evaluate(async img=>{await img.decode();if(img.naturalWidth<800||img.naturalWidth/img.naturalHeight!==1.5)throw Error('Scene is missing its 3:2 illustration');});
  assert.equal(await art.locator('img').count(),2,'direct stops only load static scene and traveler assets');
  assert.equal(await art.locator('.ww-scene-lift-art').isVisible(),false);
  assert.equal(await art.locator('.ww-scene-responder').isVisible(),false);
  assert.equal(await art.locator('.ww-scene-wave-art').isVisible(),false,'reduced motion skips the greeting');
  assert.equal(await art.locator('.ww-scene-answer').isVisible(),false);
  assert.equal(await art.locator('.ww-scene-person,.ww-scene-neighbours,.ww-scene-people').count(),0);
  assert.equal(await girl.getAttribute('src'),'/guide/traveler.png');
  await girl.evaluate(img=>img.decode());
  const size=await girl.evaluate(img=>{
   const {width,height,bottom}=img.getBoundingClientRect(),field=img.closest('.ww-scene-field').getBoundingClientRect();
   return {width,height,share:height/field.height,ground:(field.bottom-bottom)/field.height};
  });
  if(width<=640)assert.ok(size.share>=.37&&size.share<=.43,'phone figure does not dominate the scene');
  if(width>=1280)assert.ok(size.share>=.45&&size.share<=.52,'desktop figure keeps its previous proportion');
  const ground=(width<=640?[.23,.29,.17,.23,.26]:[.18,.22,.12,.17,.19])[i];
  assert.ok(Math.abs(size.ground-ground)<.007,'poses stay on the selected paved ground line');
  if(width<=640||width>=1280){
   const conversationalEyeLine=[.405,.323,.445,.397,.366][i];
   const heroEyes=1-size.ground-size.share*.88;
   assert.ok(Math.abs(conversationalEyeLine-heroEyes)<.065,'the traveler meets the other person’s eye line');
  }
  if(originalGirlSize)assert.ok(Math.abs(size.width-originalGirlSize.width)<.1&&Math.abs(size.height-originalGirlSize.height)<.1);else originalGirlSize=size;
  assert.equal(await button.getAttribute('aria-current'),'step');
  assert.ok(await trail.getByRole('link',{name:'Show me how',exact:true}).isVisible());
  const primary=trail.locator('.ww-journey-links a[href="'+target+'"]');
  assert.ok(await primary.isVisible());
  const [primaryBox,stepsBox]=await Promise.all([primary.boundingBox(),trail.locator('.ww-landing-steps').boundingBox()]);
  assert.ok(primaryBox&&stepsBox&&primaryBox.y<stepsBox.y,'the direct tool link is before the extended instructions');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const evidence=process.env.GUIDE_SCENE_SCREENSHOTS;
  if(evidence){await art.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await art.screenshot({path:evidence+'/'+width+'-'+(i+1)+'.png'});}
 }
 assert.equal(new Set(requests.filter(p=>/^\/guide\/coast-(weather|explore|events|trip|currency)\.webp$/.test(p))).size,5);
 assert.ok(requests.every(p=>!/^\/guide\/island-(neighbours|townspeople)\.webp$/.test(p)));
});

for(const width of [390,1280])test('each scene has a tool-specific two-line exchange at '+width,async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:850},isMobile:width===390,hasTouch:true});
 page.setDefaultTimeout(11000);
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.goto(base+'/help');
 const nav=page.getByRole('navigation',{name:'Journey stops'});
 const replies=['I’ll bring a rain jacket.','Yes, I’ll see what’s nearby on Explore.','I’ll check the calendar for times.','I’ve put it on Day 2 in My Trip.','I’ll compare rates and fees first.'];
 const questions=['The forecast says rain later.','Looking for a café, Rita?','The night market’s on this weekend.','When are you visiting the lookout?','Changing money for your trip?'];
 for(const [i,[name,theme]] of stations.entries()){
  const trail=page.getByRole('region',{name:'The island trail'});
  if(i===0)await trail.getByRole('button',{name:'Start the trail'}).tap();
  else await trail.getByRole('button',{name:i===4?'Go to Currency':'Next stop',exact:true}).tap();
  await page.waitForFunction(index=>{
   const f=document.querySelector('.ww-scene-landed .ww-scene-greeting-ready');
   return f?.dataset.scene===String(index+1)&&Number(getComputedStyle(f.querySelector('.ww-scene-lift-art')).opacity)>.8&&Number(getComputedStyle(f.querySelector('.ww-scene-wave-art')).opacity)<.25;
  },i,{timeout:11000});
  await page.waitForFunction(index=>{
   const f=document.querySelector('.ww-scene-landed .ww-scene-greeting-ready');
   return f?.dataset.scene===String(index+1)&&Number(getComputedStyle(f.querySelector('.ww-scene-ask')).opacity)>.85&&Number(getComputedStyle(f.querySelector('.ww-scene-answer')).opacity)===0;
  },i,{timeout:11000});
  await page.waitForFunction(index=>{
   const f=document.querySelector('.ww-scene-landed .ww-scene-greeting-ready');
   if(f?.dataset.scene!==String(index+1))return false;
   return ['.ww-scene-ask','.ww-scene-answer'].every(sel=>Number(getComputedStyle(f.querySelector(sel)).opacity)===0)&&Number(getComputedStyle(f.querySelector('.ww-scene-responder')).opacity)>.95;
  },i,{timeout:11000});
  await page.waitForFunction(index=>{
   const f=document.querySelector('.ww-scene-landed .ww-scene-greeting-ready');
   return f?.dataset.scene===String(index+1)&&Number(getComputedStyle(f.querySelector('.ww-scene-traveler-art')).opacity)>.95&&Number(getComputedStyle(f.querySelector('.ww-scene-wave-art')).opacity)===0&&Number(getComputedStyle(f.querySelector('.ww-scene-answer')).opacity)>.85&&Number(getComputedStyle(f.querySelector('.ww-scene-responder')).opacity)>.85;
  },i,{timeout:11000});
  const scene=page.locator('.ww-scene-landed .ww-scene-field');
  const reply=scene.locator('.ww-scene-answer'),wave=scene.locator('.ww-scene-wave-art'),rest=scene.locator('.ww-scene-traveler-art');
  assert.equal(await reply.textContent(),replies[i]);
  assert.equal(await scene.locator('.ww-scene-ask').textContent(),questions[i]);
  const response=scene.locator('.ww-scene-responder');
  assert.equal(await response.getAttribute('src'),'/guide/coast-'+theme+'-eyelevel.webp');
  assert.equal(await response.evaluate(img=>img.naturalWidth>0&&getComputedStyle(img).pointerEvents==='none'),true);
  assert.equal(await wave.evaluate(img=>img.naturalWidth>0),true);
  assert.equal(await reply.evaluate(el=>getComputedStyle(el).animationIterationCount),'1');
  assert.equal(await reply.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
  for(const bubble of [reply,scene.locator('.ww-scene-ask')]){
   assert.equal(await bubble.evaluate(el=>{
    const a=el.getBoundingClientRect(),b=el.closest('.ww-scene-field').getBoundingClientRect();
    return a.left>=b.left&&a.right<=b.right&&a.top>=b.top&&a.bottom<=b.bottom&&el.scrollWidth<=el.clientWidth+1;
   }),true);
  }
  const [a,b]=await Promise.all([wave.boundingBox(),rest.boundingBox()]);
  assert.ok(a&&b&&Math.abs(a.y+a.height-b.y-b.height)<1);
  const evidence=process.env.GUIDE_SCENE_SCREENSHOTS;
  if(evidence)await scene.screenshot({path:evidence+'/greeting-'+width+'-'+(i+1)+'.png'});
 }
 await page.waitForFunction(()=>[...document.querySelectorAll('.ww-scene-wave-art,.ww-scene-lift-art,.ww-scene-reply,.ww-scene-responder')].every(e=>Number(getComputedStyle(e).opacity)===0));
});

test('a station shortcut interrupts the optional walk and opens tools immediately',async t=>{
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await page.goto(base+'/help');
 const trail=page.getByRole('region',{name:'The island trail'}),nav=trail.getByRole('navigation',{name:'Journey stops'});
 await trail.getByRole('button',{name:'Start the trail'}).click();
 await trail.getByText('Walking to the next island…',{exact:true}).waitFor();
 const events=nav.getByRole('button',{name:'Events',exact:true});
 await events.press('Enter');
 await trail.getByRole('link',{name:'Open Events',exact:true}).waitFor({timeout:1000});
 assert.equal(await trail.locator('.ww-journey-story').getAttribute('data-phase'),'landed');
 assert.equal(await trail.locator('.ww-scene-wave-art').count(),0);
 assert.equal(await events.getAttribute('aria-current'),'step');
 await trail.getByRole('button',{name:'Next stop'}).click();
 await trail.getByRole('link',{name:'Open My Trip',exact:true}).waitFor({timeout:1000});
 await new Promise(resolve=>setTimeout(resolve,3300));
 assert.equal(await trail.locator('.ww-journey-story').getAttribute('data-tool'),'budget','the interrupted walk cannot land later');
});
