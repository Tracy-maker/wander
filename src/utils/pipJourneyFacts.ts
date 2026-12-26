import {readItineraries,tripDate} from './pipItinerary.mjs';
import {parseStoredTrip,STORAGE,isActualExpense} from './tripPlan.mjs';
import {currencyDecimals,formatReferenceCurrency} from './tripCurrency.ts';
type Context={tripId:string;date:string};
type Reader=Pick<Storage,'getItem'>;
type Reply={text:string;to:string;action:string};
export function pipJourneyFactIntent(q:string){
 const scoped=/\b(?:my|our|this|current|selected|saved) (?:trip|journey|plan|(?:remaining |original |planned |travel )?budget|spending|travel day)\b|\b(?:this|that|the selected) day\b|我的(?:行程|旅行|预算|消费)|这(?:趟旅行|个行程|次旅行|一天|天)|当前(?:行程|旅行|预算)|剩余预算/iu.test(q);
 if(!scoped)return null;
 // Future planning, mutations, arbitrary estimates and hypothetical questions
 // are never answered as recorded facts about the open trip.
 if(/\b(?:plan|create|draft|make)\b.{0,60}\b(?:new|trip to|trip for)\b|\b(?:add|change|edit|increase|delete|update|set|reduce|what if)\b.{0,40}\b(?:budget|expense|trip|date)\b|新增|修改|删除|调整|如果|新行程/iu.test(q))return null;
 if(/\b(?:remaining|left|over|available)\b.{0,25}\b(?:budget|spend|money)|\bbudget\b.{0,20}\b(?:remaining|left|over)\b|剩余|还剩|超支/iu.test(q))return 'remaining';
 if(/\b(?:spent|spend|spending|expenses|payments|paid|cost so far)\b|消费|已花|支出|记录了多少/iu.test(q))return 'spending';
 if(/\bbudget\b|预算/iu.test(q))return 'budget';
 if(/\b(?:date|dates|when|day number|how many days)\b|日期|几号|哪一天|第几天/iu.test(q))return 'date';
 return null;
}
export function pipJourneyFacts(question:string,context:Context|null,storage:Reader):Reply|null{
 const intent=pipJourneyFactIntent(question);
 if(!intent)return null;
 const zh=/[\u4e00-\u9fff]/u.test(question);
 const reply=(text:string,to='/trip#trip-plans',action=zh?'打开我的行程':'Open My Trip')=>({text,to,action});
 if(!context)return reply(zh?'先打开你要查询的已保存行程，我再按该行程的实际记录回答。':'Open the saved trip you mean in My Trip so I can check its records without guessing.');
 try{
  const plan=readItineraries(storage).find(value=>value.id===context.tripId);
  if(!plan)return reply(zh?'找不到这趟已保存的行程。':'I couldn’t find that saved trip.');
  const to='/trip/pip/'+encodeURIComponent(plan.id)+'?view=spending&date='+encodeURIComponent(context.date);
  if(intent==='date'){
   const last=tripDate(plan.startDate,plan.days.length-1);
   return reply(zh?plan.destination+' 的行程日期为 '+plan.startDate+' 至 '+last+'。当前选中的日期是 '+context.date+'。':plan.destination+' is planned for '+plan.startDate+' to '+last+'. The selected date is '+context.date+'.',
    '/trip/pip/'+encodeURIComponent(plan.id)+'?date='+encodeURIComponent(context.date));
  }
  const format=(amount:number,currency:string)=>formatReferenceCurrency(amount,currency);
  const budget=(plan.budget>0||plan.budgetIntent==='zero')?format(plan.budget,plan.currency):plan.budgetIntent==='free'?(zh?'只选择免费活动（餐饮、住宿和交通另计）':'Free activities only; meals, stays and transport may cost extra'):(zh?'尚未设置':'Not set');
  if(intent==='budget')return reply(zh?plan.destination+' 的原币预算是 '+budget+'。这是计划预算，不是实际消费。':plan.destination+' has an original planned budget of '+budget+'. That is a plan, not actual spending.',to,zh?'查看预算':'View trip budget');
  const records=parseStoredTrip(storage.getItem(STORAGE)).trip.expenses.filter(expense=>expense.itineraryId===plan.id&&isActualExpense(expense));
  const dayOnly=intent==='spending'&&/\b(?:this|that|the selected) day\b|这一天|这天|所选日期/iu.test(question);
  const relevant=dayOnly?records.filter(expense=>expense.day===context.date):records;
  const totals=new Map<string,number>();
  for(const expense of relevant)totals.set(expense.currency,(totals.get(expense.currency)??0)+expense.amount);
  const shown=[...totals].map(([currency,minor])=>format(minor/10**currencyDecimals(currency),currency)).join(' · ');
  const own=(totals.get(plan.currency)??0)/10**currencyDecimals(plan.currency);
  const others=[...totals.keys()].some(value=>value!==plan.currency);
  if(intent==='spending')return reply(zh?(dayOnly?context.date+' ':plan.destination+' ')+'已记录消费：'+(shown||'还没有消费记录。')+(shown?'。不同币种保持原值。':''):(dayOnly?context.date+' ':plan.destination+' ')+'recorded spending: '+(shown||'no recorded expenses yet.')+(shown?'. Original currencies are not combined.':''),to,zh?'查看记录':'View spending');
  if(plan.budget<=0&&plan.budgetIntent!=='zero')return reply(zh?'这趟行程没有金额预算。已记录消费：'+(shown||'暂无')+'。':'There is no numeric budget for this trip. Recorded spending: '+(shown||'none yet')+'.',to,zh?'查看预算':'View trip budget');
  const remaining=plan.budget-own;
  const difference=format(Math.abs(remaining),plan.currency);
  const portion=others?(zh?'这只是原预算币种的余额；其他币种还需核对汇率。':'This is the same-currency balance only; other currencies need a verified exchange rate.'):'';
  const text=zh?'计划预算 '+budget+'；已记录消费 '+(shown||'暂无')+'；'+(remaining<0?'原预算币种超出 ':'原预算币种剩余 ')+difference+'。'+portion:
   'Planned budget '+budget+'; recorded spending '+(shown||'none yet')+'; '+(remaining<0?'over by ':'remaining ')+difference+'. '+portion;
  return reply(text.trim(),to,zh?'查看预算':'View trip budget');
 }catch{return reply(zh?'暂时无法读取这趟行程的实际记录。请打开 My Trip 核对。':'I couldn’t read this trip’s records right now. Check My Trip before relying on a balance.');}
}
