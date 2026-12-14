import type {BrowserType} from 'playwright';
const {test}=require('node:test') as typeof import('node:test');
const assert:typeof import('node:assert/strict')=require('node:assert/strict');
const {chromium}=require('playwright') as {chromium:BrowserType};
const base=process.env.TEST_APP_URL||'http://127.0.0.1:8787';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname)) throw Error('Local test server required');
for(const width of [390,1280])test('centered currency trend shows date gaps and follows the pair at '+width,async()=>{
 const browser=await chromium.launch();try{
  const page=await browser.newPage({viewport:{width,height:820}});
  await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_ok:PositionCallback,fail:PositionErrorCallback)=>fail({code:1} as GeolocationPositionError)}}));
  const urls:URL[]=[];
  await page.route('https://open.er-api.com/**',r=>r.fulfill({headers:{'access-control-allow-origin':'*'},json:{result:'success',base_code:'USD',time_last_update_unix:1797010800,rates:{AUD:1.5,USD:1,CNY:7.1}}}));
  await page.route('https://api.frankfurter.dev/**',r=>{
   const u=new URL(r.request().url());urls.push(u);
   const from=u.searchParams.get('base'), to=u.searchParams.get('quotes'), today=u.searchParams.get('to');
   const prior=new Date(new Date(today+'T00:00:00Z').valueOf()-86400000).toISOString().slice(0,10);
   return r.fulfill({headers:{'access-control-allow-origin':'*'},json:from==='AUD'?[{date:prior,base:from,quote:to,rate:.647}]:[]});
  });
  await page.goto(base+'/currency');
  await page.getByRole('button',{name:'AUD to USD',exact:true}).click();
  const trend=page.getByRole('region',{name:'7-day exchange rate trend'});
  await trend.locator('dd').filter({hasText:'No quote'}).waitFor();
  await trend.getByText('1 AUD = 0.647 USD').waitFor();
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
  await page.getByTestId('currency-total').waitFor();
  await page.getByRole('button',{name:'CNY to USD',exact:true}).click();
  await trend.getByText(/No recent reference quotes/).waitFor();
  await page.getByTestId('currency-total').waitFor();
  assert.ok(urls.every(u=>!u.searchParams.has('amount')));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
 }finally{await browser.close();}
});
