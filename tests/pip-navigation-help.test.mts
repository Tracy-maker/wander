import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pipNavigationIntent,pipNavigationHelp} from '../src/utils/pipNavigationHelp.ts';
const empty={getItem:()=>null};
const store={getItem:(key:string)=>key==='wander.pip.itineraries.v1'?JSON.stringify([{id:'nav-tokyo',destination:'Tokyo, Japan',name:'Tokyo trip',currency:'JPY',budget:10000,startDate:'2027-03-20',days:[{id:'d1',items:[]}]}]):null};
test('English and Chinese navigation help identifies real feature names without a model',()=>{
 for(const [q,i] of [['找不到功能','menu'],['我找不到东西','menu'],['Where can I record an expense?','record'],['在哪里记账','record'],['怎么自动规划','plan'],['Where is My Favorites?','favorites'],['Where is the What If tab?','simulation'],['预算在哪里','budget'],['旅行回忆在哪里','memories'],['同步在哪里','account'],['Where are spending reports?','report'],['世界时钟页面在哪里','clock'],['Where do I add a stop?','day'],['哪里添加酒店','day'],['在哪里手动规划','manual']])assert.equal(pipNavigationIntent(q),i,q);
 for(const q of ['Plan a trip to Tokyo','What is my remaining budget?','Where can I eat in Tokyo?','What is the weather tomorrow?','Where is the Eiffel Tower?','How much does the ticket cost?','我的预算还剩多少','帮我安排东京两天行程','Show me events in London'])assert.equal(pipNavigationIntent(q),null,q);
});
test('known local trip context supplies only fixed scoped navigation and preserves the date',()=>{
 const r=pipNavigationHelp('怎么自动规划','/trip/pip/nav-tokyo','?view=overview',store);assert.equal(r?.to,'/trip/pip/nav-tokyo?view=plan&date=2027-03-20&page=places#trip-pip-actions');
 assert.equal(pipNavigationHelp('在哪里记账','/trip/pip/nav-tokyo','',store)?.to,'/trip/pip/nav-tokyo?view=spending&date=2027-03-20');
 assert.equal(pipNavigationHelp('What If tab在哪里','/trip/pip/nav-tokyo','',store)?.to,'/trip/pip/nav-tokyo?view=what-if&date=2027-03-20');
 assert.equal(pipNavigationHelp('怎么自动规划','/trip/pip/other','',store)?.to,'/trip');
 assert.equal(pipNavigationHelp('在哪里记账','/','',empty)?.to,'/trip#trip-log');
 assert.equal(pipNavigationHelp('在哪里手动规划','/','',empty)?.to,'/trip#trip-starter');
 assert.equal(pipNavigationHelp('Where do I add a stop?','/trip/pip/nav-tokyo','',store)?.to,'/trip/pip/nav-tokyo?view=plan&date=2027-03-20&page=day');
 assert.ok(pipNavigationHelp('Find a feature','/','',empty)?.links?.every(x=>x.to.startsWith('/')&&!x.to.startsWith('//')));
});
