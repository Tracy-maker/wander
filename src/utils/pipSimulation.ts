import {readJourneyContext} from './journeyContext.ts';
import {tripDate} from './pipItinerary.mjs';
import {tripReviewClock} from './tripLifecycle.mjs';

type Reader=Pick<Storage,'getItem'>;
/** Explicit simulation request opens a read-only review, not a route call. */
export function pipSimulationIntent(question:string){
 if(!/\b(?:what if|simulate|compare (?:my |our |this )?(?:journey|trip|plans?|alternatives?|routes?)|parallel journey)\b|如果|假如|模拟|平行旅行|比较方案/iu.test(question))return null;
 if(/\b(?:new trip|another trip|book|pay|cancel my booking)\b|新旅行|新行程|预订|付款/u.test(question))return null;
 if(/\b(?:rain(?:s|ing|y)?|weather|storm|snow|hot|heat)\b|下雨|天气|暴雨|下雪|太热/iu.test(question))return 'rain';
 if(/\b(?:tired|sleep|rest)\b|太累|休息|睡觉/iu.test(question))return 'sleep';
 if(/\b(?:walk|walking|on foot)\b|走路|步行/iu.test(question))return 'walk';
 if(/\b(?:budget|spend|money|cost|expensive|cheaper)\b|预算|花费|省钱|太贵/iu.test(question))return 'spend';
 if(/\b(?:late|time|shorter|delay)\b|迟到|时间不够|缩短|晚了/iu.test(question))return 'time';
 if(/\b(?:closed|closure|skip|unavailable)\b|关闭|关门|跳过/iu.test(question))return 'skip';
 if(/\b(?:parallel journey|compare)\b|平行旅行|比较方案/iu.test(question))return 'parallel';
 return null;
}
export function pipSimulationReply(question:string,pathname:string,search:string,storage:Reader,session?:Reader,now=new Date()){
 const scenario=pipSimulationIntent(question);
 if(!scenario)return null;
 const zh=/[\u4e00-\u9fff]/u.test(question);
 const context=readJourneyContext(pathname,search,storage,session,now);
 if(!context)return {text:zh?'先打开你想模拟的已保存行程。我不会猜测或改动其他行程。':'Open the saved trip you want to simulate first. I won’t guess or change another trip.',to:'/trip#trip-plans',action:zh?'打开行程':'Open My Trip'};
 let date=context.date;
 if(/\b(?:tomorrow|today|tonight|this afternoon)\b|明天|今天|今晚|今下午/iu.test(question)){
  if(!context.city)return {text:zh?'还没有确认目的地时区，请先选择行程日期。':'The destination time zone is not confirmed. Choose the trip day first.',to:'/trip/pip/'+encodeURIComponent(context.tripId)+'?view=what-if',action:'Open What If'};
  const today=tripReviewClock(context.city.zone,now).today;
  date=/\btomorrow\b|明天/iu.test(question)?tripDate(today,1):today;
  if(!context.plan.days.some((_,i)=>tripDate(context.plan.startDate,i)===date))return {text:zh?'该日期不在这趟行程内，请先选择需要模拟的旅行日。':'That local date is outside this trip. Choose one of its travel days before simulating.',to:'/trip/pip/'+encodeURIComponent(context.tripId)+'?view=what-if',action:'Open What If'};
 }
 if(context.status==='completed')return {text:zh?'这趟行程已归档，我不会自动修改它。':'This trip is archived; I won’t change its completed record.',to:'/trip/pip/'+encodeURIComponent(context.tripId)+'?view=memories',action:zh?'查看回忆':'View My Memories'};
 const params=new URLSearchParams({view:'what-if',date,pipScenario:scenario});
 return {text:zh?'我们可以先模拟 '+date+' 的方案。原行程和已经付款、预约或完成的项目都受保护；路线验证需你主动确认。':"Let's review a hypothetical alternative for "+date+". Your original plan and completed, booked or paid stops stay protected. You can choose whether to verify real routes.",to:'/trip/pip/'+encodeURIComponent(context.tripId)+'?'+params,action:zh?'打开 What If':'Review in What If'};
}
