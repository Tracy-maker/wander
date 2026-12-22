import type {BrowserType} from 'playwright';
const {test}=require('node:test') as typeof import('node:test');
const assert:typeof import('node:assert/strict')=require('node:assert/strict');
const {chromium}=require('playwright') as {chromium:BrowserType};
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname)) throw Error('Local test server required');
for(const width of [320,390,768,1024,1440,1920])test('currency trend shows date gaps and follows the pair at '+width,async()=>{
 const browser=await chromium.launch();try{
  const page=await browser.newPage({viewport:{width,height:820}});
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_ok:PositionCallback,fail:PositionErrorCallback)=>fail({code:1} as GeolocationPositionError)}}));
  const urls:URL[]=[];
  await page.route('https://open.er-api.com/**',r=>r.fulfill({headers:{'access-control-allow-origin':'*'},json:{result:'success',base_code:'USD',time_last_update_unix:1797010800,rates:{AUD:1.5,USD:1,CNY:7.1, CAD:1.4, RUB:80, KRW:1600, INR:86, JPY:160, EUR:.92}}}));
  await page.route('https://api.frankfurter.dev/**',r=>{
   const u=new URL(r.request().url());urls.push(u);
   const from=u.searchParams.get('base'), to=u.searchParams.get('quotes'), today=u.searchParams.get('to');
   const dayAgo=(days:number)=>new Date(new Date(today+'T00:00:00Z').valueOf()-days*86400000).toISOString().slice(0,10);
   return r.fulfill({headers:{'access-control-allow-origin':'*'},json:from==='AUD'?[
    {date:dayAgo(5),base:from,quote:to,rate:.66},{date:dayAgo(4),base:from,quote:to,rate:.65},
    {date:dayAgo(1),base:from,quote:to,rate:.647},
   ]:[]});
  });
  await page.goto(base+'/currency');
  await page.getByRole('button',{name:'AUD to USD',exact:true}).click();
  const trend=page.getByRole('region',{name:'7-day exchange rate trend'});
  await trend.getByText(/No quote published yet for/).waitFor();
  await trend.getByText(/0\.46%/).waitFor();
  assert.equal(await trend.locator('circle.ww-trend-point').count(),3);
  assert.equal(await trend.locator('line.ww-trend-line').count(),1,'Only adjacent real quotes are connected');
  assert.equal(await trend.locator('svg text').count(),6,'Both axes have labelled ticks');
  assert.equal(await trend.locator('svg text').filter({hasText:'0.66'}).count(),1);
  await trend.getByRole('link',{name:'Frankfurter'}).waitFor();
  await trend.getByText('1 AUD = 0.647 USD').waitFor();
  const badge=trend.locator('.ww-trend-pair');
  assert.match(await badge.innerText(),/AUD.*→.*USD/s);
  const inspector=trend.getByRole('group',{name:/Inspect daily rates/});
  await inspector.focus();
  assert.match(await inspector.innerText(),/No quote/);
  await inspector.press('ArrowLeft');
  assert.match(await inspector.innerText(),/0\.647/);
  await inspector.press('ArrowLeft');
  assert.match(await inspector.innerText(),/No quote/);
  if (width===390 || width===768 || width===1440) {
   await trend.locator('svg rect').nth(1).hover();
   assert.match(await inspector.innerText(),/0\.66/);
   if (process.env.CURRENCY_SCREEN_DIR) {
    await inspector.evaluate(el=>(el as HTMLElement).blur());
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:process.env.CURRENCY_SCREEN_DIR+'/currency-'+width+'.png',fullPage:true});
   }
  }
  const graph=await trend.getByRole('img').boundingBox(), plot=await trend.locator('.ww-trend-plot').boundingBox();
  assert.ok(graph&&plot);
  assert.ok(graph.width<=plot.width+2 && graph.width>=Math.min(plot.width,632)-2,'chart fills usable plot width without overflow');
  await trend.getByText('View daily rates').click();
  assert.equal(await trend.getByRole('row').count(),8);
  assert.equal(await trend.getByRole('cell',{name:'No quote',exact:true}).count(),4);
  const [from,to]=await page.locator('.ww-currency-trigger').evaluateAll(elements=>elements.map(el=>{
   const box=el.getBoundingClientRect();return {y:box.y,height:box.height,width:box.width};
  }));
  assert.ok(from.height>=44&&Math.abs(from.height-to.height)<=1);
  assert.ok(Math.abs(from.width-to.width)<=1);
  assert.ok(width>600?Math.abs(from.y-to.y)<=1:to.y>from.y);
  await page.getByTestId('currency-total').waitFor();
  await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
  assert.ok(await badge.evaluate(el=>el.getBoundingClientRect().right<=el.parentElement!.getBoundingClientRect().right+1));
  const zoomed=await page.locator('.ww-currency-fields :is(.ww-currency-trigger,.ww-currency-swap)').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().height));
  assert.equal(zoomed.length,3);
  assert.ok(zoomed.every(height=>height>=44));
  assert.deepEqual(await page.locator('.ww-currency-trigger>span>strong').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().right<=node.parentElement!.getBoundingClientRect().right+1)),[true,true]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
  await page.evaluate(()=>{document.documentElement.style.fontSize='100%';});
  await page.getByRole('button',{name:'CNY to USD',exact:true}).click();
  await trend.getByText(/No recent reference quotes/).waitFor();
  assert.match(await badge.innerText(),/CNY.*→.*USD/s);
  await page.getByTestId('currency-total').waitFor();
  assert.ok(urls.every(u=>!u.searchParams.has('amount')));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
 }finally{await browser.close();}
});
