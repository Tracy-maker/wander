const assert=require('node:assert/strict');
const {test}=require('node:test');
const {chromium,webkit}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
const origin=new URL(base).origin;
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Local test server required');

const cases=[
 ['Chromium narrow phone',chromium,320,700,true,'/maintenance'],
 ['Chromium phone',chromium,390,844,true,'/help'],
 ['Chromium landscape phone',chromium,700,390,true,'/help'],
 ['Chromium laptop',chromium,1280,900,false,'/maintenance'],
 ['Chromium wide desktop',chromium,1440,900,false,'/maintenance'],
];
if(process.env.CI||process.env.TEST_FOOTER_WEBKIT==='true'){
 cases.push(['WebKit phone',webkit,390,844,true,'/help'],
  ['WebKit narrow phone',webkit,320,700,true,'/maintenance']);
}

for(const [label,engine,width,height,mobile,path] of cases){
 test(label+' reaches the page footer without covering its controls',async t=>{
  const browser=await engine.launch();
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin)return route.abort();
   if(url.pathname.startsWith('/api/'))return route.fulfill({status:503,json:{}});
   return route.continue();
  });
  await page.goto(base+path);
  // The shared footer is visible while lazy User Guide is still loading.
  // Wait for its real content before scrolling against the document height.
  if(path==='/help')await page.getByRole('heading',{name:'Plan your first trip.',exact:true}).waitFor();
  const footer=page.getByRole('contentinfo');
  await footer.getByRole('link',{name:'Data & pricing',exact:true}).waitFor();
  await footer.getByRole('link',{name:'Privacy Policy',exact:true}).waitFor();
  assert.equal(await footer.getByRole('link',{name:'Explore',exact:true}).count(),0,'Explore remains in the primary navigation, not duplicated in the footer');
  await page.getByRole('button',{name:'Ask Pip',exact:true}).waitFor();
  if(path==='/help')await page.getByRole('button',{name:'Ask Pip about this tool',exact:true}).waitFor();
  await page.evaluate(()=>window.scrollTo(0,document.scrollingElement.scrollHeight));
  await page.waitForFunction(()=>document.scrollingElement.scrollHeight-window.innerHeight-window.scrollY<=2);
  const fit=await footer.evaluate(el=>{
   const doc=document.scrollingElement, clipped=[];
   const pip=document.querySelector('.pip-launch').getBoundingClientRect();
   const viewport=window.visualViewport, bottom=viewport?Math.min(innerHeight,viewport.height+viewport.offsetTop):innerHeight;
   let minHeight=Infinity;
   for(const link of el.querySelectorAll('a,button')){
    const rect=link.getBoundingClientRect();
    minHeight=Math.min(minHeight,rect.height);
    if(rect.left<pip.right&&rect.right>pip.left&&rect.top<pip.bottom&&rect.bottom>pip.top){
     clipped.push(link.textContent.trim());
    }
   }
   return {gap:bottom-el.getBoundingClientRect().bottom,
    pageGap:doc.scrollHeight-(el.getBoundingClientRect().bottom+scrollY),
    overflow:doc.scrollWidth-doc.clientWidth,clipped,minHeight,
    edges:[2,innerWidth/2,innerWidth-2].every(x=>el.contains(document.elementFromPoint(x,bottom-2)))};
  });
  assert.ok(Math.abs(fit.gap)<=2,JSON.stringify(fit));
  assert.ok(Math.abs(fit.pageGap)<=2,JSON.stringify(fit));
  assert.ok(fit.overflow<=1,JSON.stringify(fit));
  assert.deepEqual(fit.clipped,[]);
  assert.equal(fit.edges,true);
  if(mobile)assert.ok(fit.minHeight>=44,JSON.stringify(fit));
  const balance=await footer.evaluate(el=>{
   const rect=selector=>el.querySelector(selector).getBoundingClientRect();
   const shell=rect('.ww-shell'),brand=rect('.ww-site-footer-brand'),help=rect('nav[aria-label="Help and information"]'),trust=rect('nav[aria-label="Trust and policies"]'),version=rect('.ww-site-footer-version'),meta=rect('.ww-site-footer-meta'),copyright=rect('.ww-site-footer-meta p');
   return {left:brand.left-shell.left,right:shell.right-trust.right,help:help.left-shell.left,trust:trust.left-shell.left,brandBottom:brand.bottom,navTop:help.top,trustTop:trust.top,helpRight:help.right,trustLeft:trust.left,versionRight:meta.right-version.right,copyrightLeft:copyright.left-meta.left,shellWidth:shell.width};
  });
  assert.ok(Math.abs(balance.left)<=1&&Math.abs(balance.right)<=1&&Math.abs(balance.copyrightLeft)<=1,JSON.stringify(balance));
  assert.ok(Math.abs(balance.navTop-balance.trustTop)<=1&&balance.helpRight<=balance.trustLeft+1,JSON.stringify(balance));
  if(width>760){
   assert.ok(balance.help>balance.shellWidth*.5&&Math.abs(balance.versionRight)<=1,JSON.stringify(balance));
  }else assert.ok(balance.navTop>=balance.brandBottom-1,JSON.stringify(balance));
  if(process.env.FOOTER_SCREENSHOTS)await page.screenshot({path:process.env.FOOTER_SCREENSHOTS+'/footer-'+width+'.png',animations:'disabled'});

  const about=footer.getByRole('button',{name:'About WanderWhiz'});
  await about.focus();
  await page.keyboard.press('Enter');
  const dialog=page.getByRole('dialog',{name:'About WanderWhiz'});
  await dialog.waitFor();
  await dialog.getByRole('button',{name:'Close About WanderWhiz'}).click();
  await dialog.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.activeElement?.textContent==='About WanderWhiz');
  // Removing duplicate footer shortcuts must not remove the actual navigation.
  const menu=page.getByRole('button',{name:'Open navigation',exact:true});
  if(await menu.isVisible())await menu.click();
  const nav=page.getByRole('navigation',{name:'Main navigation'});
  for(const [name,href] of [['Explore','/attractions'],['My trip','/trip']]){
   const link=nav.getByRole('link',{name,exact:true});await link.waitFor();
   assert.equal(await link.getAttribute('href'),href);
  }
 });
}
