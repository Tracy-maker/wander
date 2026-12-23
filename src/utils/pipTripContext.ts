import {readJourneyContext} from './journeyContext.ts';

type ReadStorage=Pick<Storage,'getItem'>;
export function readPipTripContext(pathname:string,search:string,storage:ReadStorage,session?:ReadStorage){
 const context=readJourneyContext(pathname,search,storage,session);
 return context?{city:context.city,date:context.date,tripId:context.tripId}:null;
}

export const refersToActiveTrip=(question:string)=>/\b(?:(?:my|this|the) (?:trip|plan|travel day)|(?:this|that|the selected) day)\b|行程|这一天|这天|那天|所选日期/iu.test(question);
export const asksDeviceLocation=(question:string)=>/\b(?:my actual location|my device location|near me|where i am|my location|my area|weather here|forecast here)\b|设备定位|真实位置|我这儿|我这里|我所在/iu.test(question);
export const hasPipWeatherTime=(question:string)=>/\b(?:\d{4}-\d{2}-\d{2}|now|today|tomorrow|tonight|weekend|week|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|next month|morning|afternoon|evening)\b|现在|今天|明天|后天|今晚|早上|下午|晚上|周[一二三四五六日天末]|星期|下周|下个月|\d{1,2}月\d{1,2}[日号]/iu.test(question);
