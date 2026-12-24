const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Tests require a local server.');

test('Pip answers an Agenda day using only the city/date feed and keeps results out of model history',async()=>{
 const browser=await chromium.launch(process.env.TEST_CHROMIUM_BINARY?{executablePath:process.env.TEST_CHROMIUM_BINARY}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const hits=[],posts=[];
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/api/events'){
    hits.push(Object.fromEntries(url.searchParams));
    return route.fulfill({json:{events:[{id:'1',title:'Synthetic public museum event',start:'2026-12-20',source:'Museum calendar',url:'https://example.test/museum-event'}],sources:['Museum calendar'],coverage:'single-source'}});
   }
   if(url.pathname==='/api/travel-agent'){
    posts.push(route.request().postDataJSON());
    return route.fulfill({json:{answer:'A separate travel question.'}});
   }
   return url.origin===new URL(base).origin?route.continue():route.abort();
  });
  await page.goto(base);
  await page.getByRole('button',{name:'Ask Pip',exact:true}).click();
  const chat=page.getByRole('complementary',{name:'Pip travel assistant'});
  const ask=async text=>{await chat.getByRole('textbox',{name:'Ask Pip'}).fill(text);await chat.getByRole('button',{name:'Send',exact:true}).click();};
  await ask('Events in Tokyo on 2026-12-20');
  await chat.getByText(/Synthetic public museum event/).waitFor();
  assert.match(await chat.getByRole('link',{name:/Open Agenda/}).getAttribute('href'),/date=2026-12-20/);
  assert.equal(posts.length,0);
  assert.equal(hits.length,1);
  assert.deepEqual(Object.keys(hits[0]).sort(),['city','country','from','lat','lng','to','zone']);
  assert.equal(hits[0].from,'2026-12-20');
  assert.equal(hits[0].to,hits[0].from);
  await ask('How can I avoid jet lag on a long flight?');
  await chat.getByText('A separate travel question.').waitFor();
  assert.equal(posts.length,1);
  assert.doesNotMatch(JSON.stringify(posts[0]),/museum event|Events in Tokyo on 2026-12-20/);
 }finally{await browser.close();}
});
