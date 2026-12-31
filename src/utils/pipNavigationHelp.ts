import {readJourneyContext} from './journeyContext.ts';

type Reader=Pick<Storage,'getItem'>;
type HelpKind='menu'|'plan'|'new'|'day'|'manual'|'places'|'favorites'|'record'|'budget'|'simulation'|'memories'|'settings'|'map'|'account'|'insights'|'report'|'weather'|'currency'|'clock'|'events'|'explore';
type HelpLink={to:string;action:string};
type HelpReply={text:string;to?:string;action?:string;links?:HelpLink[];guidedFallback?:string};

/** Explicit site-navigation questions only. Real destination, price, weather and saved-data questions keep their existing paths. */
export function pipNavigationIntent(question:string):HelpKind|null{
 const q=question.trim().toLowerCase().replace(/[?？!！。]+$/u,'');
 if(/^(?:find a feature|help me find a feature|where (?:do i|can i) (?:start|find things)|i(?:’|')?m lost|i (?:can(?:’|')?t|cannot) find (?:anything|the feature)|站内导航|功能在哪[儿里]?|找不到功能|我找不到功能|找不到东西|我找不到东西|怎么使用(?:这个网站|wanderwhiz)|我该点什么|不知道点哪里)$/iu.test(q))return 'menu';
 const navigation=/\b(?:where (?:is|are|do i|can i|should i)|how (?:do i|can i)|can(?:’|')?t find|cannot find|find the|open the|go to|which (?:page|button|tab))\b|哪里|在哪|哪儿|找不到|怎么(?:打开|进入|找到|记账|自动规划|看|查)|点什么|哪个(?:按钮|页面|入口)/iu.test(q);
 if(!navigation)return null;
 // Questions about actual costs, exchange quotations, city forecasts or a specific place are not UI help.
 if(/\b(?:how much|how many|temperature|forecast (?:for|in)|rate (?:of|for)|tomorrow|today in|tickets? (?:cost|price))\b|多少|多少钱|明天(?:的)?天气|今天(?:的)?天气|几度|还剩|汇率是多少/iu.test(q))return null;
 if(/\b(?:manual (?:trip )?plan(?:ning)?|plan (?:a |my )?trip manually)\b|手动规划|手动创建/iu.test(q))return 'manual';
 if(/\b(?:new (?:trip|journey)|create (?:a |my )?(?:new )?trip|start (?:a |my )?trip)\b|新(?:旅行|行程)|创建(?:旅行|行程)/iu.test(q))return 'new';
 if(/\b(?:what if|simulat(?:e|ion)|alternative journey)\b|模拟|替代方案|what\s*if/iu.test(q))return 'simulation';
 if(/\b(?:favorites?|favourites?|bookmarks?|saved places)\b|收藏/iu.test(q))return 'favorites';
 if(/\b(?:record|log|add|enter)\b.{0,28}\b(?:expense|payment|spending|receipt)s?\b|\b(?:daily spending|expense form|my spending)\b|记账|消费记录|记录消费|付款记录/iu.test(q))return 'record';
 if(/\b(?:budget|spending targets)\b|预算/iu.test(q))return 'budget';
 if(/\b(?:memories|trip history|archive|travel journal)\b|旅行回忆|旅行历史|旅行记录|归档|游记/iu.test(q))return 'memories';
 if(/\b(?:account|sync|backup|sign in|log in|login)\b|登录|账号|账户|同步|备份/iu.test(q))return 'account';
 if(/\b(?:insights|spending analysis)\b|消费分析|支出分析/iu.test(q))return 'insights';
 if(/\b(?:reports?|spending report)\b|报表|消费报告|旅行报告/iu.test(q))return 'report';
 if(/\b(?:route map|route planning|my routes|my plan map|map (?:page|tab))\b|路线地图|路线规划入口|行程地图/iu.test(q))return 'map';
 if(/\b(?:find places|add (?:a |an )?(?:stop|hotel|stay)|my plan|my itinerary|edit (?:my |the |this )?itinerary)\b|添加(?:景点|活动|酒店|住宿)|行程页面|我的计划/iu.test(q))return 'day';
 if(/\b(?:saved place picker|place picker|add a favorite to (?:a|my) trip)\b|收藏加入行程/iu.test(q))return 'places';
 if(/\b(?:trip settings|plan settings|edit (?:the |my |this )?(?:trip dates?|travel dates?))\b|旅行设置|行程设置|修改(?:旅行|行程)日期/iu.test(q))return 'settings';

 if(/\b(?:plan with pip|draft with pip|ask pip to plan|automatic planning|auto(?:matically)? plan|ai (?:trip )?plan(?:ning)?)\b|自动规划|智能规划|(?:用|让|叫)(?:pip|派普|皮普|派)规划|(?:pip|派普|皮普|派)规划入口/iu.test(q))return 'plan';
 // Public tools require a feature/page cue rather than a real-world search.
 if(/\b(?:page|tab|feature|tool|section|button|menu|website|wanderwhiz)\b|页面|功能|按钮|入口|网站/iu.test(q)){
  if(/\bweather\b|天气/iu.test(q))return 'weather';
  if(/\b(?:currency|exchange rate)\b|汇率|货币/iu.test(q))return 'currency';
  if(/\b(?:world clock|time zone|globe)\b|世界时钟|时区|地球/iu.test(q))return 'clock';
  if(/\b(?:agenda|events|holidays)\b|活动|节假日/iu.test(q))return 'events';
  if(/\b(?:explore|food|attractions|stays)\b|探索|景点|餐厅|住宿/iu.test(q))return 'explore';
 }
 return null;
}
export function pipNavigationHelp(question:string,pathname:string,search:string,local:Reader,session?:Reader):HelpReply|null{
 const kind=pipNavigationIntent(question);if(!kind)return null;
 const zh=/[\u4e00-\u9fff]/u.test(question);
 let current:ReturnType<typeof readJourneyContext>=null;
 try{current=readJourneyContext(pathname,search,local,session);}catch{/* Open the journey list rather than infer a private trip. */}
 const tr=(en:string,cn:string)=>zh?cn:en;
 const link=(to:string,en:string,cn:string):HelpLink=>({to,action:tr(en,cn)});
 const answer=(en:string,cn:string,target:HelpLink):HelpReply=>({text:tr(en,cn),...target});
 const journeys=link('/trip','Open My Journeys','打开我的旅行');
 const view=(v:string,page?:string,hash='')=>current?`/trip/pip/${encodeURIComponent(current.tripId)}?view=${v}&date=${encodeURIComponent(current.date)}${page?'&page='+page:''}${hash}`:'/trip';
 const needTrip=(en:string,cn:string)=>answer(en,cn,journeys);
 switch(kind){
  case 'menu':return {text:tr('I can take you straight to a feature. Choose an option, or ask where something is.','找不到功能？点下面的入口，或者直接告诉我你要做什么。'),links:[...(current&&current.status!=='completed'?[link(view('plan','places','#trip-pip-actions'),'Plan this trip with Pip','让 Pip 规划这趟旅行')]:[]),link('/trip','My Journeys','我的旅行'),link('/trip#trip-favorites','My Favorites','我的收藏'),link(current?view('spending'):'/trip#trip-log','Record spending','记账'),link(current?view('what-if'):'/trip',current?'What If':'Choose a trip for What If',current?'模拟旅行':'选择旅行后模拟'),link(current?view('memories'):'/trip',current?'My Memories':'Choose a trip for memories',current?'旅行回忆':'选择旅行后回顾'),link('/trip#trip-sync','My Account / Sync','账号及同步')],guidedFallback:tr('Plan a new trip with Pip','让 Pip 规划新旅行')};
  case 'manual':return answer('Open the manual trip form. You can create your own plan without AI.','打开手动创建旅行表单，不需要使用 AI。',link('/trip#trip-starter','Make a trip','手动创建旅行'));
  case 'day':return current?answer('Open My Itinerary for the selected day. Choose Edit itinerary, then Add stop. Manage the whole trip’s stays in Overview.','打开 My Itinerary 当天行程，点 Edit itinerary 再点 Add stop。整趟旅行的住宿安排在 Overview。',link(view('plan','day'),'Open My Itinerary','打开 My Itinerary')):needTrip('Choose a saved trip first, then open My Itinerary.','先选择已有旅行，再打开 My Itinerary。');
  case 'places':return current&&current.status!=='completed'?answer('Open Find places to add saved places to this trip.','打开 Find places，将收藏加入这趟旅行。',link(view('plan','places'),'Find places','打开地点选择')):needTrip('Choose an active trip before adding saved places.','先选择一个正在规划的旅行，再添加收藏。');
  case 'new':return {...answer('Open My Journeys, then Ask Pip to plan. I can also start the guided setup here. Your existing trips stay unchanged.','在我的旅行里选 Ask Pip to plan，也可以从这里开始。原有旅行不会被覆盖。',journeys),guidedFallback:tr('Plan a new trip with Pip','让 Pip 规划新旅行')};
  case 'plan':return current&&current.status!=='completed'?answer('I can draft suggestions for the open time in this trip. Choose Draft with Pip, then review before adding. Existing stops stay in place.','我可以帮你安排这趟旅行的空闲时间。点 Draft with Pip，预览后再确认，原有行程不变。',link(view('plan','places','#trip-pip-actions'),'Open Pip planning','打开 Pip 规划')):{...needTrip('Open a saved active trip to fill its open time, or start a separate new trip with Pip.','打开正在规划的已有旅行，就可以让 Pip 补充空闲时间；也能单独开始一趟新旅行。'),guidedFallback:tr('Plan a new trip with Pip','让 Pip 规划新旅行')};
  case 'favorites':return answer('All your saved places are under My Favorites.','所有收藏都在 My Favorites。',link('/trip#trip-favorites','My Favorites','打开我的收藏'));
  case 'record':return answer(current?'Open My Spending for this trip to record a payment.':'Open Daily Spending to record, edit or review expenses.','打开记账页面，可以填写日期、类别、金额及币种。',link(current?view('spending'):'/trip#trip-log','Record spending','打开记账'));
  case 'budget':return answer('Open the budget and spending view to check your planned and recorded amounts.','打开预算页面，查看计划费用及实际消费。',link(current?view('spending'):'/trip#trip-budget','View budget','打开预算'));
  case 'simulation':return current?answer('What If compares alternatives without changing the original until you confirm.','What If 可对比替代方案，确认前不会修改原计划。',link(view('what-if'),'Open What If','打开 What If')):needTrip('Choose the trip you want to simulate, then select What If.','先选择你要模拟的旅行，再进入 What If。');
  case 'memories':return current?answer('Open My Memories for visits, notes and trip review.','打开旅行回忆，查看到访记录和笔记。',link(view('memories'),'My Memories','打开旅行回忆')):needTrip('Open My Journeys to review trip history, or select a trip and My Memories.','在 My Journeys 查看旅行历史，或选择某次旅行的 My Memories。');
  case 'settings':return current?answer('Open Overview for trip dates, stays and settings. Edit the budget in My Spending.','在 Overview 查看日期、住宿及设置；在 My Spending 修改预算。',link(view('overview','settings'),'Trip settings','打开旅行设置')):needTrip('Choose a saved trip first, then open its settings.','先选择一趟旅行，再打开设置。');
  case 'map':return current?answer('Open My Routes for the selected travel day.','打开当前旅行当天的 My Routes 路线地图。',link(view('routes'),'Open My Routes','打开 My Routes')):needTrip('Choose your trip, then open My Routes.','先选择旅行，再进入 My Routes。');
  case 'account':return answer('Account and sync controls are on My Account / Sync.','登录、同步以及备份设置都在 My Account / Sync。',link('/trip#trip-sync','My Account / Sync','打开账号及同步'));
  case 'insights':return answer('Spending insights are in Daily Spending.','消费分析在 Daily Spending。',link('/trip?spendingView=insights#trip-spending','Spending insights','打开消费分析'));
  case 'report':return answer('Spending reports are in Daily Spending; a completed journey review is in My Memories.','消费报告在 Daily Spending；旅行回顾在 My Memories。',link('/trip?spendingView=reports#trip-spending','Spending reports','打开消费报告'));
  case 'weather':return answer('Open Weather to check local conditions.','打开 Weather 查询当地天气。',link('/weather','Weather','打开天气'));
  case 'currency':return answer('Open Currency for exchange-rate lookup and conversion.','打开 Currency 查询和换算汇率。',link('/currency','Currency','打开货币换算'));
  case 'clock':return answer('Open World Clock for local time and the globe.','打开 World Clock 查看当地时间及地球。',link('/time','World Clock','打开世界时钟'));
  case 'events':return answer('Open Agenda for events and public holidays.','打开 Agenda 查看活动和公共假日。',link('/events','Agenda','打开活动日历'));
  case 'explore':return answer('Open Explore to browse places, food and stays.','打开 Explore 查看景点、餐饮和住宿。',link('/attractions','Explore','打开探索'));
 }
}
