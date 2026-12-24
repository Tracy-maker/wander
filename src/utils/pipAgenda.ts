import {addDays,fetchEvents,localDate,searchEventCities} from './eventCities.mjs';
import type {EventCity,EventFeed} from './eventCities.mjs';
import {exactDestinationCity,isSavedTripCity,tripCityLabel} from './itineraryDestination.ts';
import {listingFailure} from './agendaMonthFeed.ts';
import {safeLink} from './mapData.mjs';
import {eventOccursOn} from './tripPlan.mjs';
import {isPipTripCreationRequest,validDate} from './pipItinerary.mjs';
import {publicDestinationLink} from './pipDestination.mjs';
import {asksDeviceLocation,refersToActiveTrip} from './pipTripContext.ts';

type AgendaRequest={city:string; date:string; chinese:boolean; trip:boolean};
export function pipAgendaRequest(question:string):AgendaRequest|null{
 const q=question.trim().replace(/[?？。！!]+$/u,'').trim();
 if(isPipTripCreationRequest(q)||asksDeviceLocation(q))return null;
 const en=q.match(/^(?:what(?:['’]s| is) on|what(?:['’]s| is) happening|(?:find |show me )?events)(?: in (.+))?$/i);
 const zh=q.match(/^(.{0,82}?)(?:的)?(?:有什么活动|有哪些活动|活动)$/u);
 if(!en&&!zh){
  const bare=q.match(/^(?:what(?:['’]s| is) on|(?:find |show me )?events)\s+(today|tomorrow|on \d{4}-\d{2}-\d{2}|(?:on |for )(?:this|that|the selected) day)$/i);
  if(!bare)return null;
  return {city:'',date:bare[1].replace(/^on /i,''),chinese:false,trip:refersToActiveTrip(q)};
 }
 let city=(en?.[1]??zh?.[1]??'').trim();
 const when=city.match(en?/\s+(?:on\s+)?(\d{4}-\d{2}-\d{2}|today|tomorrow)$/i:/(\d{4}-\d{2}-\d{2}|今天|明天)$/u);
 let date=when?.[1]??'';
 if(when)city=city.slice(0,when.index).trim();
 if(/^(?:today|tomorrow|今天|明天|\d{4}-\d{2}-\d{2})$/iu.test(city)){date=city;city='';}
 const trip=refersToActiveTrip(q);
 if(/^(?:(?:my|this|the) (?:trip|travel day)|(?:this|that|the selected) day|(?:我的|本次)?行程|这一天|这天|那天|所选日期)$/iu.test(city))city='';
 if(city&&!/^[\p{L}][\p{L}\p{M} .,\-’']{0,69}$/u.test(city))return null;
 return {city,date,chinese:Boolean(zh),trip};
}

const textField=(value:unknown,max:number)=>typeof value==='string'?value.replace(/[\r\n\t]+/g,' ').trim().slice(0,max):'';
type Options={
 signal:AbortSignal; selectedCity?:string; trip?:{city:EventCity|null;date:string}|null; now?:Date;
 lookup?:typeof searchEventCities; listings?:(city:EventCity,from:string,to:string,signal:AbortSignal)=>Promise<EventFeed>;
};
export async function directAgenda(question:string,{signal,selectedCity,trip,now=new Date(),lookup=searchEventCities,listings=fetchEvents}:Options){
 const request=pipAgendaRequest(question);
 if(!request)return null;
 const zh=request.chinese, reply=(text:string,to='/events')=>({text,to,action:zh?'打开 Agenda':'Open Agenda'});
 const deadline=AbortSignal.any([signal,AbortSignal.timeout(8500)]);
 try{
  signal.throwIfAborted();
  let city=request.city?null:request.trip?trip?.city:exactDestinationCity(selectedCity??'');
  if(request.city&&!city){
   const catalogue=exactDestinationCity(request.city);
   // Existing aliases are useful for querying localised names, not confirmation.
   // Query the canonical city but preserve any administrative/country qualifier.
   const parts=request.city.replace(/，/gu,',').split(',').map(x=>x.trim());
   const query=[catalogue?.name||parts[0],...parts.slice(1)].join(', ');
   const candidates=(await lookup(query,deadline)).filter(candidate=>isSavedTripCity(query,candidate));
   deadline.throwIfAborted();
   if(candidates.length!==1)return reply(zh?'请加上城市所在的国家或地区，我再查。':'Which city and country did you mean?');
   city=candidates[0];
  }
  if(!city?.country)return reply(zh?'你想查哪个城市、哪一天的活动？':'Which city and date should I check?');
  const today=localDate(city.zone,now);
  const rawDate=request.date.toLowerCase();
  const date=rawDate==='tomorrow'||rawDate==='明天'?addDays(today,1):rawDate==='today'||rawDate==='今天'?today:
   /^\d/.test(rawDate)?rawDate:request.trip&&trip?trip.date:today;
  if(!validDate(date))return reply(zh?'这个日期不对，请用 YYYY-MM-DD。':'That date isn’t valid. Try YYYY-MM-DD.');
  const label=tripCityLabel(city.name,city.country)||city.name;
  const url=publicDestinationLink('/events',{lat:city.lat,lng:city.lng,label});
  const to=url+(url.includes('?')?'&':'?')+'date='+encodeURIComponent(date);
  let feed:EventFeed;
  try{feed=await listings(city,date,date,deadline); deadline.throwIfAborted();}
  catch(error){signal.throwIfAborted();if(listingFailure(error,deadline)==='timeout')return reply(zh?'活动查询超时，请稍后重试。':'Event listings timed out. Try again shortly.',to);if(listingFailure(error,deadline)==='throttled')return reply(zh?'活动查询暂时过于频繁，请稍后重试。':'Too many event checks just now. Try again shortly.',to);return reply(zh?`现在查不到 ${label} 在 ${date} 的活动资料。`:`I couldn't check listings for ${label} on ${date}.`,to);}
  const sources=[...new Set((Array.isArray(feed.sources)?feed.sources:[]).map(s=>textField(s,70)).filter(Boolean))].slice(0,4).join(' · ');
  const scope=feed.stale?(zh?'这些是上次查到的结果，可能已变。':'These are previously checked listings and may have changed.'):
   feed.quotaLimited?(zh?'一个活动来源的免费额度已用完，可以在 Agenda 查看当地官方日历。':'An event source reached its free allowance. Open Agenda for the local visitor calendar, where available.'):
   feed.timedOut?(zh?'部分活动来源查询超时。':'Some event sources timed out.'):
   feed.sourceUnavailable?(zh?'部分活动来源暂时不可用。':'Some event sources are temporarily unavailable.'):
   feed.partial||feed.truncated||feed.limitedScope||feed.coverage==='single-source'?(zh?'来源覆盖有限，可能还有其他活动。':'Coverage is limited; other sources may have more events.'):
   (zh?'仅限已接入的来源。':'Only connected sources were checked.');
  const found=feed.events.filter(row=>row&&eventOccursOn(row,date)&&textField(row.title,120)&&textField(row.source,70)&&safeLink(row.url));
  const placeAndDate=`${label} · ${date}`;
  const sourceLine=sources?`\n${zh?'已查来源':'Sources checked'}: ${sources}`:'';
  if(!found.length)return reply(`${placeAndDate}\n${zh?'没查到可核实的活动。':'No verified listings found.'} ${scope}${sourceLine}`,to);
  const bullets=found.slice(0,3).map(row=>`• ${[textField(row.title,120),textField(row.venue,80),textField(row.source,70)].filter(Boolean).join(' · ')}`);
  return reply(`${placeAndDate}\n${bullets.join('\n')}${sourceLine}\n${scope} ${zh?'出发前请向主办方确认。':'Check with the organizer before going.'}`,to);
 }catch{signal.throwIfAborted();return reply(zh?'我现在查不到可核实的活动。':'I couldn’t verify event listings right now.');}
}
