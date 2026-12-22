const {installArtworkFixture}=require('./fixtures/artwork-fixture.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Use an isolated local server.');
const stations=[
 ['Weather','weather','/weather'],
 ['Explore','explore','/attractions'],
 ['Agenda','events','/events'],
 ['My Trip','trip','/trip'],
 ['Currency','currency','/currency'],
];
const removedDialogue=/Looking for a café|I’ll check Explore|Night market this weekend|I’ll check when it starts|Rain’s due later|I’ll pack a rain jacket|When’s the lookout|Day 2, in My Trip|Exchanging money|I’ll compare rates and fees/;
async function launch(t,width,reducedMotion='no-preference'){
 const b=await chromium.launch();t.after(()=>b.close());
 const p=await b.newPage({viewport:{width,height:900},reducedMotion,isMobile:width<600,hasTouch:width<600});p.setDefaultTimeout(10000);
 await p.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await installArtworkFixture(p);
 await p.goto(base+'/help');return p;
}
async function confirmScene(p,i){
 const [label,key,target]=stations[i];
 const trail=p.getByRole('region',{name:'Interactive tool trail'});
 const art=trail.getByRole('figure',{name:label+' illustration'});
 const img=art.getByRole('img');
 await img.waitFor();
 const originalArt=['user-guide/weather.webp','user-guide/explore.webp','user-guide/agenda.webp','user-guide/trip.webp','user-guide/currency.webp'];
 assert.equal(await img.getAttribute('src'),'/guide/'+originalArt[i]);
 await img.evaluate(x=>x.decode());
 const traveler=art.locator('.ww-hiker-pose');
 assert.equal(await traveler.count(),0,'integrated scene paintings do not render the character twice');
 assert.equal(await art.locator('img[alt=""]').count(),0,'the old alternate traveler is absent');
 const mapIdle=trail.locator('.ww-map-hiker .ww-hiker-pose:not([data-walking])');
 await mapIdle.waitFor();
 const map=await mapIdle.evaluate(el=>{
  const style=getComputedStyle(el);
  return {background:style.backgroundImage,size:style.backgroundSize};
 });
 assert.match(map.background,/guide-walker-still\.webp/,'overview uses the photographic traveler artwork');
 assert.equal(await trail.getByRole('group',{name:'Scene conversation'}).count(),0);
 assert.equal(await trail.locator('.ww-scene-bubble,.ww-face-motion,.ww-speech-leader').count(),0);
 assert.equal(await p.getByText(removedDialogue).count(),0,'dialogue is not relocated under the scene or hidden elsewhere');
 const [links,steps]=await Promise.all([trail.locator('.ww-journey-links a[href="'+target+'"]').boundingBox(),trail.locator('.ww-landing-steps').boundingBox()]);
 assert.ok(links&&steps&&links.y<steps.y);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
}
for(const width of [320,390,768,1280])test('direct stations show clean artwork without dialogue or motion at '+width,async t=>{
 const p=await launch(t,width,'reduce');
 const nav=p.getByRole('navigation',{name:'Journey stops'});
 for(const i of [0,1,2,3,4,2,0]){
  const button=nav.getByRole('button',{name:stations[i][0],exact:true});
  await button.click();await confirmScene(p,i);
  assert.equal(await button.getAttribute('aria-current'),'step');
 }
});
test('clicking a station walks along the map without extra playback controls',async t=>{
 const p=await launch(t,390);const trail=p.getByRole('region',{name:'Interactive tool trail'});
 const stops=trail.getByRole('navigation',{name:'Journey stops'}),status=trail.getByText('Moving to the next tool…');
 await stops.getByRole('button',{name:'Weather',exact:true}).click();await status.waitFor();
 const walker=trail.locator('.ww-map-hiker');
 const before=await walker.boundingBox();
 await p.waitForTimeout(410);
 const after=await walker.boundingBox();
 assert.ok(before&&after&&(Math.abs(before.x-after.x)>1||Math.abs(before.y-after.y)>1),'the traveler moves along the map');
 await confirmScene(p,0);
 for(const label of ['Walk between stops','Jump to stops','Replay conversation'])assert.equal(await trail.getByRole('button',{name:label,exact:true}).count(),0);
 await stops.getByRole('button',{name:'My Trip',exact:true}).click();await status.waitFor();
 await confirmScene(p,3);
 assert.equal(await trail.locator('.ww-journey-story').getAttribute('data-phase'),'landed');
 assert.equal(await status.count(),0);
});

test('the photographic map traveler decodes with transparency and stays aligned with the island path in both directions',async t=>{
 const p=await launch(t,390);
 const trail=p.getByRole('region',{name:'Interactive tool trail'});
 const sprite=trail.locator('.ww-hiker-pose');
 const file='/guide/user-guide/guide-walker-still.webp';
 assert.ok((await sprite.evaluate(el=>getComputedStyle(el).backgroundImage)).includes(file));
 assert.equal(await sprite.getAttribute('data-walking'),null);
 assert.match(await sprite.evaluate(el=>getComputedStyle(el).backgroundPosition),/^50% 100%$/,'the resting map traveler starts with the same pose as the painting');
 const chart=trail.locator('.ww-trail-landscape');
 assert.equal(await chart.getAttribute('src'),'/guide/user-guide/overview.webp');
 const dimensions=await chart.evaluate(async img=>{
  await img.decode();
  return {native:[img.naturalWidth,img.naturalHeight],rendered:img.clientWidth/img.clientHeight};
 });
 assert.deepEqual(dimensions.native,[1440,960]);
 assert.ok(Math.abs(dimensions.rendered-1.5)<.02);
 assert.equal(await trail.locator('.ww-coin-island-paint').count(),0,'photographic overview has no hand-painted overlay');
 assert.equal(await trail.locator('.ww-trail-bridge').count(),0);
 const bridgeCrossings=await trail.locator('.ww-trail-chart polyline[stroke-dasharray]').evaluateAll(lines=>lines.flatMap(line=>{const points=line.getAttribute('points').split(' ').map(pair=>pair.split(',').map(Number));return points.slice(1).flatMap(([x,y],i)=>{const [px,py]=points[i];return (px<300&&x>=300)?[py+(y-py)*(300-px)/(x-px)]:[];});}));
 assert.equal(bridgeCrossings.length,1,'illustrative route crosses the central river once');
 assert.ok(bridgeCrossings[0]>=210&&bridgeCrossings[0]<=224,'dotted route meets the visible central bridge');
 const alpha=await sprite.evaluate(async (_,url)=>{
  const img=new Image();img.src=url;await img.decode();
  const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
  const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
  const clear=[[0,0],[canvas.width-1,0],[0,canvas.height-1],[canvas.width-1,canvas.height-1]].map(([x,y])=>ctx.getImageData(x,y,1,1).data[3]);
  let feet=-1;
  for(let y=canvas.height-1;y>=0;y--)if(ctx.getImageData(0,y,canvas.width,1).data.some((a,i)=>i%4===3&&a>=128)){feet=y;break;}
  return {clear,feet,size:[img.naturalWidth,img.naturalHeight]};
 },file);
 assert.deepEqual(alpha.clear,[0,0,0,0]);
 assert.deepEqual(alpha.size,[512,768]);
 assert.ok(alpha.feet>=740,'the original traveler remains planted near its baseline');
 const nav=trail.getByRole('navigation',{name:'Journey stops'});
 const walking=trail.getByText('Moving to the next tool…',{exact:true});
 await nav.getByRole('button',{name:'Explore',exact:true}).click();
 await walking.waitFor();
 assert.equal(await sprite.getAttribute('data-walking'),'true');
 await trail.locator('.ww-hiker-pose[data-gait=ready]').waitFor();
 const gait='/guide/user-guide/guide-walker-walk.webp';
 const phases=await sprite.evaluate(el=>{
  const cycle=el.getAnimations()[0];cycle.pause();
  const period=cycle.effect.getTiming().duration;
  const result=Array.from({length:6},(_,i)=>{
   cycle.currentTime=(i+.5)*period/6;
   const style=getComputedStyle(el);
   return [parseFloat(style.backgroundPositionX),style.backgroundImage,style.transform];
  });
  cycle.play();return result;
 });
 assert.deepEqual(phases.map(([position])=>position),[0,20,40,60,80,100]);
 assert.ok(phases.every(([,source,transform])=>source.includes(gait)&&transform==='none'),'real foot poses replace the vertical bob');
 const footFrames=await sprite.evaluate(async (_,url)=>{
  const img=new Image();img.src=url;await img.decode();
  const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
  const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
  const poses=Array.from({length:6},(_,i)=>{
   const footMask=ctx.getImageData(i*160,165,160,60).data;
   let hash=0,baseline=-1;
   for(let pixel=0;pixel<9600;pixel++)if(footMask[pixel*4+3]>=128){
    hash=(hash+Math.imul(pixel+1,pixel+19))>>>0;baseline=Math.floor(pixel/160)+165;
   }
   return [hash,baseline];
  });
  return {width:img.naturalWidth,height:img.naturalHeight,poses};
 },gait);
 assert.deepEqual([footFrames.width,footFrames.height],[960,225]);
 assert.equal(new Set(footFrames.poses.map(([hash])=>hash)).size,6,'all six lower-leg silhouettes are distinct');
 assert.ok(footFrames.poses.every(([,baseline])=>baseline>=220),'each pose has a boot on the same ground baseline');
 const aligned=await trail.evaluate(el=>{
  const walker=el.querySelector('.ww-map-hiker');
  const frames=walker.getAnimations()[0]?.effect.getKeyframes()??[];
  const route=Array.from(el.querySelectorAll('.ww-trail-chart polyline[stroke-dasharray]'),p=>p.getAttribute('points').split(' ')).flat().map(p=>p.split(',').map(Number));
  return frames.length>=3&&frames.every(frame=>route.some(([x,y])=>Math.abs(parseFloat(frame.left)*6-x)<.1&&Math.abs(parseFloat(frame.top)*4-y)<.1));
 });
 assert.ok(aligned,'the traveler uses the same coordinates as the original dotted routes');
 await confirmScene(p,1);
 await nav.getByRole('button',{name:'Weather',exact:true}).click();
 await walking.waitFor();
 await trail.locator('.ww-hiker-back').waitFor();
 await confirmScene(p,0);
});

test('keyboard focus follows the destination when an animated dock or pager control disappears',async t=>{
 const p=await launch(t,1200,'reduce');
 const trail=p.getByRole('region',{name:'Interactive tool trail'});
 const nav=trail.getByRole('navigation',{name:'Journey stops'});
 const expectFocused=async label=>assert.equal(await nav.getByRole('button',{name:label,exact:true}).evaluate(el=>el===document.activeElement),true);
 const start=trail.getByRole('button',{name:'Start the trail'});
 await start.focus();await p.keyboard.press('Enter');await confirmScene(p,0);await expectFocused('Weather');
 const next=trail.getByRole('button',{name:'Next stop'});
 await next.focus();await p.keyboard.press('Space');await confirmScene(p,1);await expectFocused('Explore');
 await p.reload();
 const cove=trail.getByRole('button',{name:'Open the Currency stop'});
 await cove.focus();await p.keyboard.press('Enter');await confirmScene(p,4);await expectFocused('Currency');
});

test('the traveler changes walking direction when the Currency bridge turns back toward My Trip',async t=>{
 const p=await launch(t,390);
 await p.emulateMedia({reducedMotion:'reduce'});
 const trail=p.getByRole('region',{name:'Interactive tool trail'}),nav=trail.getByRole('navigation',{name:'Journey stops'});
 await nav.getByRole('button',{name:'Currency',exact:true}).click();await confirmScene(p,4);
 await p.emulateMedia({reducedMotion:'no-preference'});
 await nav.getByRole('button',{name:'My Trip',exact:true}).click();
 await trail.getByText('Moving to the next tool…',{exact:true}).waitFor();
 const walker=trail.locator('.ww-hiker-stride:has(.ww-hiker-pose[data-walking=true])');await walker.waitFor();
 await p.waitForFunction(()=>document.querySelector('.ww-hiker-stride:has(.ww-hiker-pose[data-walking=true])')?.getAnimations().length>0);
 const direction=await walker.evaluate(el=>el.getAnimations().flatMap(a=>a.effect.getKeyframes()).map(f=>f.transform));
 assert.equal(direction[0],'scaleX(-1)');
 assert.ok(direction.includes('scaleX(1)'),'the traveler turns to face the rising bridge after the fork');
 await confirmScene(p,3);
});

for(const width of [390,1280])test('User Guide has five photographic scroll chapters and accessible manual instructions at '+width,async t=>{
 const p=await launch(t,width);
 await p.getByRole('heading',{name:'User Guide',exact:true}).waitFor();
 assert.equal(await p.getByText('Quick Start',{exact:true}).count(),0);
 const art=p.locator('.ww-story-chapter .ww-chapter-art');
 assert.equal(await art.count(),5);
 assert.deepEqual(await p.getByRole('navigation',{name:'Travel story chapters'}).getByRole('link').allTextContents(),['Weather','Explore','Agenda','My Trip','Currency']);
 const photo=art.first();
 const scroll=async fraction=>{
  await photo.evaluate((el,f)=>scrollTo(0,scrollY+el.getBoundingClientRect().top-innerHeight*(1-.72*f)),fraction);
  await photo.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  return photo.evaluate(el=>({scale:new DOMMatrix(getComputedStyle(el.querySelector('img')).transform).a,clip:getComputedStyle(el).clipPath}));
 };
 const entering=await scroll(.15),settled=await scroll(1);
 assert.equal(entering.scale,1);assert.equal(settled.scale,1);
 assert.notEqual(entering.clip,settled.clip);
 assert.ok(parseFloat(entering.clip.match(/inset\(0(?:px|%) ([\d.]+)%/)?.[1]??'0')>45,'photo unfolds visibly across most of its width');
 for(const img of await art.locator('img').all()){
  await img.scrollIntoViewIfNeeded();
  await img.evaluate(el=>el.decode());
  assert.ok(await img.evaluate(el=>el.naturalWidth>=1200));
 }
 await p.emulateMedia({reducedMotion:'reduce'});
 await p.waitForFunction(()=>getComputedStyle(document.querySelector('.ww-story-chapter .ww-chapter-art img')).transform==='none');
 assert.equal(await photo.evaluate(el=>getComputedStyle(el).clipPath),'none');
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await p.getByRole('navigation',{name:'Travel story chapters'}).getByRole('link',{name:'Currency',exact:true}).click();
 const last=p.locator('#guide-travel-story-currency');
 await last.getByText('Check the conversion estimate.').waitFor();
 await last.getByRole('link',{name:'Continue to Currency'}).click();
 await p.waitForURL('**/currency');
});

test('interactive guide opens from the selected route pin and never shifts the frame',async t=>{
 const p=await launch(t,1280);
 const trail=p.getByRole('region',{name:'Interactive tool trail'});
 const stage=trail.locator('.ww-trail-stage');
 const before=await stage.evaluate(el=>({w:el.offsetWidth,h:el.offsetHeight}));
 await trail.getByRole('button',{name:'Weather',exact:true}).click();
 const reveal=trail.locator('.ww-scene-revealing');
 await reveal.waitFor();
 const frames=await reveal.evaluate(el=>{
  const animation=el.getAnimations()[0];
  if(!animation)return null;
  animation.pause();
  const end=animation.effect.getTiming().duration;
  animation.currentTime=end*.05;const opened=getComputedStyle(el).clipPath;
  animation.currentTime=end*.95;const unfolded=getComputedStyle(el).clipPath;
  animation.play();
  return {opened,unfolded,name:animation.animationName};
 });
 assert.ok(frames&&frames.name==='ww-guide-open'&&frames.opened!==frames.unfolded);
 assert.ok(frames.opened.includes('inset(')&&frames.unfolded.includes('inset('));
 await trail.getByRole('heading',{name:'Check the weather',exact:true}).waitFor();
 assert.deepEqual(await stage.evaluate(el=>({w:el.offsetWidth,h:el.offsetHeight})),before);
 await p.emulateMedia({reducedMotion:'reduce'});
 await trail.getByRole('button',{name:'Explore',exact:true}).click();
 await trail.getByRole('heading',{name:'Explore what’s nearby',exact:true}).waitFor();
 assert.equal(await trail.locator('.ww-scene-layer').evaluate(el=>el.getAnimations().length),0);
});
