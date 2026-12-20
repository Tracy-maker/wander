import type {BrowserType} from 'playwright';
const {test}=require('node:test') as typeof import('node:test');
const assert:typeof import('node:assert/strict')=require('node:assert/strict');
const {chromium}=require('playwright') as {chromium:BrowserType};
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname)) throw Error('Local test server required');
for(const width of [320,390,768,1024,1440,1920])test('centered currency trend shows date gaps and follows the pair at '+width,async()=>{
 const browser=await chromium.launch();try{
  const page=await browser.newPage({viewport:{width,height:820}});
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_ok:PositionCallback,fail:PositionErrorCallback)=>fail({code:1} as GeolocationPositionError)}}));
  const urls:URL[]=[];
  await page.route('https://open.er-api.com/**',r=>r.fulfill({headers:{'access-control-allow-origin':'*'},json:{result:'success',base_code:'USD',time_last_update_unix:1797010800,rates:{AUD:1.5,USD:1,CNY:7.1}}}));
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
  const flags=badge.locator('[data-flag]');
  assert.deepEqual(await flags.evaluateAll(nodes=>nodes.map(node=>[node.getAttribute('data-flag'),node.textContent])),[['AU','🇦🇺'],['US','🇺🇸']]);
  assert.match(await badge.innerText(),/AUD.*→.*USD/s);
  assert.ok(await flags.evaluateAll(nodes=>nodes.every(node=>node.getAttribute('aria-hidden')==='true')));
  const graph=await trend.getByRole('img').boundingBox(),card=await trend.boundingBox();
  assert.ok(graph&&card);
  assert.ok(Math.abs((graph.x+graph.width/2)-(card.x+card.width/2))<=2);
  const available=await trend.evaluate(el=>{
   const style=getComputedStyle(el);
   return el.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
  });
  assert.ok(graph.width<=available+2 && graph.width>=Math.min(available,632)-2,'chart fills usable card width without overflow');
  await trend.getByText('View daily rates').click();
  assert.equal(await trend.getByRole('row').count(),8);
  assert.equal(await trend.getByRole('cell',{name:'No quote',exact:true}).count(),4);
  const [amount,from,swap,to]=await page.locator('.ww-currency-fields :is(input[inputmode=decimal],.ww-currency-trigger,.ww-currency-swap)').evaluateAll(elements=>elements.map(el=>{
   const box=el.getBoundingClientRect();return {y:box.y,height:box.height};
  }));
  assert.ok([amount,from,swap,to].every(box=>box.height>=44&&Math.abs(box.height-from.height)<=1));
  assert.ok([swap,to].every(box=>Math.abs(box.y-from.y)<=1));
  assert.ok(amount.y<=from.y);
  await page.getByTestId('currency-total').waitFor();
  await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
  assert.ok(await badge.evaluate(el=>el.getBoundingClientRect().right<=el.parentElement!.getBoundingClientRect().right+1));
  const zoomed=await page.locator('.ww-currency-fields :is(.ww-currency-trigger,.ww-currency-swap)').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().height));
  assert.equal(zoomed.length,3);
  assert.ok(zoomed.every(height=>height>=44&&Math.abs(height-zoomed[0])<=1));
  assert.deepEqual(await page.locator('.ww-currency-trigger>span>strong').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().right<=node.parentElement!.getBoundingClientRect().right+1)),[true,true]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
  await page.evaluate(()=>{document.documentElement.style.fontSize='100%';});
  await page.getByRole('button',{name:'CNY to USD',exact:true}).click();
  await trend.getByText(/No recent reference quotes/).waitFor();
  assert.deepEqual(await flags.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-flag'))),['CN','US']);
  await page.getByTestId('currency-total').waitFor();
  assert.ok(urls.every(u=>!u.searchParams.has('amount')));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
 }finally{await browser.close();}
});
