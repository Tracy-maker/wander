import {workspaceLocalStorage,workspaceSessionStorage} from '../../../utils/deviceWorkspaceScope';
import {pipTravelRequest,matchesRequestedDestination,applyDietaryConstraint} from '../../../utils/pipTravelRequest';
import type {TripPreferences} from '../../../utils/pipTripPreferences';
import {PIP_BROWSER_DEADLINE_MS} from '../../../utils/pipTiming';
import {essentialsTool} from '../../../utils/travelEssentialsNavigation';
import {activeJourneysFull,activeJourneyLimitMessage} from '../../../utils/journeyCapacity';
import {countUsage} from '../../../utils/localUsage';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {fullDeviceTripStorage,isPipTripCreationRequest,pipTripLimitMessage,validateItinerary} from '../../../utils/pipItinerary.mjs';
import PipMascot from './PipMascot';
import PipSpatial from './PipSpatial';
import PipTripQuestions from './PipTripQuestions';
import {confirmedChatCity,exactDestinationCity,isSavedTripCity,tripCityLabel} from '../../../utils/itineraryDestination';
import PipGreetings,{useGreetingPreference} from './PipGreetings';
import {greetingFor} from '../../../utils/pipGreetings.mjs';
import {quickReplies,smallTalk,offlineMoodReply,smallTalkRotationKey} from '../../../utils/pipSmallTalk.mjs';
import {pipJourneyFacts,pipJourneyFactIntent} from '../../../utils/pipJourneyFacts';
import {pipNavigationHelp} from '../../../utils/pipNavigationHelp';
import {pipSimulationReply} from '../../../utils/pipSimulation';
import {pipJourneyOffer} from '../../../utils/pipJourneyOffer';
import {applyExplicitPipChoices,boundedPipPlanHistory,pipPlanContinuation,pipPlanningChoices} from '../../../utils/pipPlanningContext';
import type {PipPlanningChoices,PlanningTurn} from '../../../utils/pipPlanningContext';
import {directClock,directExchangeRate,globalClock,looksLikeToolCall} from '../../../utils/pipDirectTools.mjs';
import {directAgenda,pipAgendaRequest} from '../../../utils/pipAgenda';
import {clampPosition,readPipPreferences} from '../../../utils/pipPosition.mjs';
import type {EventCity} from '../../../utils/eventCities.mjs';
import {searchCities,type SearchLocation} from '../../../utils/mapProviders.mjs';
import {asksDeviceLocation,hasPipWeatherTime,readPipTripContext,refersToActiveTrip} from '../../../utils/pipTripContext';
import {keepPipDraft,pipDraftUrl} from '../../../utils/pipDraftReview';
import {tripDiscoveryLink} from '../../../utils/discoveryTrip';
import {containsPrivatePipDetail,isSavedPipTripWrite,pipPrivateReply,pipSavedTripReply} from '../../../utils/pipPrivacy';
import {isDirectWeather,pipPlaceIntent,wantsNearby,isNearbyDiscovery,publicExploreLink,publicDestinationLink,getPipLocalPosition} from '../../../utils/pipDestination.mjs';
import type {CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode} from 'react';
import type {PipPreferences} from '../../../utils/pipPosition.mjs';
type Destination = SearchLocation & {city?:EventCity};
type Message = {role: 'You' | 'Pip'; text: string; planningStart?: boolean; directData?: boolean; navigationHelp?: boolean; cityChoices?: Destination; planCity?: Destination; error?: boolean; quotaPaused?: boolean; guidedFallback?: string; guidedChoices?:PipPlanningChoices & {city?:string;confirmedCity?:string;destinationCity?:EventCity;departureCity?:string;preferences?:TripPreferences}; to?: string; action?: string; weatherFollowUp?: string; weatherAnswer?: boolean; exchangeRateSource?: boolean; links?: {to: string; action: string}[]} & (
 {options: Destination[]; followUp: string; intent: NonNullable<ReturnType<typeof pipPlaceIntent>>['kind']}
 | {options?: never; followUp?: never; intent?: never}
);
type PipOpenDetail = {intent?: 'plan-new-trip'; question?: string; weatherTip?: {title: string; text: string}; location?: Destination | null; trigger?: HTMLElement};
type PipStyle = CSSProperties & {'--pip-size'?: string; '--pip-launch-size'?: string};
type DragTarget = 'launcher' | 'panel';
type DragGesture = {kind: DragTarget; id: number; x: number; y: number; left: number; top: number; width: number; height: number; moved: boolean};
const topics: Record<string,string>={'/':'Plan a trip','/maps':'Find local food','/attractions':'Discover things to do','/weather':'What should I pack?','/events':'Find events','/time':'Understand local time','/trip':'Plan my trip'};
const planRequest=(text: string)=>isPipTripCreationRequest(text)||/\b(?:itinerary|(?:plan|make|create).{0,45}(?:trip|travel)|travel plan)\b|行程|旅行计划/i.test(text);
const planTerm=/\bitinerar(?:y|ies)\b/i;
function everydayPlanWords(answer:string){
 return answer.replace(/https?:\/\/[^\s<>]+|\b(?:(?:travel|trip) )?itinerar(?:y|ies)\b/gi,match=>{
  if(/^https?:\/\//i.test(match))return match;
  const text=/ies$/i.test(match)?'trip plans':'trip plan';
  return /^[A-Z]/.test(match)?text[0].toUpperCase()+text.slice(1):text;
 });
}
const viewport=()=>({width:window.innerWidth,height:window.innerHeight});
export default function Pip({children}: {children: ReactNode}){
 const localStorage=workspaceLocalStorage(),sessionStorage=workspaceSessionStorage();
 const navigate=useNavigate();
 const {pathname,search,hash}=useLocation(),tool=essentialsTool(pathname),topic=pathname==='/attractions'&&new URLSearchParams(search).get('view')==='food'?topics['/maps']:tool==='weather'?topics['/weather']:tool==='clock'?topics['/time']:tool==='currency'?'Check exchange rates':topics[pathname]||'Explore a destination';
 const [prefs,setPrefs]=useState(()=>readPipPreferences(localStorage));
 const [view,setView]=useState(viewport),[open,setOpen]=useState(false),[settings,setSettings]=useState(false);
 const [greetings,setGreetings]=useGreetingPreference(),[dragging,setDragging]=useState(false);
 // Keep the time-based hello on lighter pages; it can cover Agenda’s day and card controls.
 const onAgenda=/^\/events\/?$/.test(pathname);
 const editingTrip=pathname==='/trip'&&['#trip-sync','#trip-starter','#trip-log','#trip-spending','#trip-budget'].includes(hash);
 const showGreeting=greetings&&!onAgenda&&tool!=='clock'&&tool!=='currency'&&!editingTrip;
 const offer=open?pipJourneyOffer(pathname,search,localStorage,sessionStorage):null;
 const openNow=useRef(open),currentPath=useRef(pathname);
 openNow.current=open;currentPath.current=pathname;
 const [waitingLong,setWaitingLong]=useState(false);
 const [question,setQuestion]=useState(''),[messages,setMessages]=useState<Message[]>([]),[busy,setBusy]=useState(false),[destination,setDestination]=useState<Destination | null>(null);
 const [guided,setGuided]=useState<{id:number;city:string;destinationCity?:EventCity;days?:number;fromCityChat?:boolean;start?:string;choices?:PipPlanningChoices & {destinationCity?:EventCity;departureCity?:string;preferences?:TripPreferences}}|null>(null);
 const [guidedChat,setGuidedChat]=useState(false);
 const opener=useRef<HTMLElement|null>(null);
 const focusWeatherAnswer=useRef(false);
 const touchOpenTimer=useRef<number>();
 const conversation=useRef<Message[]>([]);
 const replyCursor=useRef<Partial<Record<NonNullable<ReturnType<typeof smallTalkRotationKey>>,number>>>({});
 const travellerUsedPlanTerm=useRef(false);
 useEffect(()=>{conversation.current=messages;},[messages]);
 const freeQuotaUntil=useRef(0);
 useEffect(()=>{if(!busy){setWaitingLong(false);return;}const timer=window.setTimeout(()=>setWaitingLong(true),12000);return()=>window.clearTimeout(timer);},[busy]);
 const request=useRef<{controller: AbortController; turn: Message} | null>(null),gesture=useRef<DragGesture | null>(null),suppressClick=useRef(false),panel=useRef<HTMLElement>(null),launcher=useRef<HTMLButtonElement>(null),input=useRef<HTMLInputElement>(null),messageList=useRef<HTMLDivElement>(null),restoreFocus=useRef(false);
 const update=useCallback((patch: Partial<PipPreferences>)=>setPrefs(old=>({...old,...patch})),[]);
 useEffect(()=>{try{localStorage.setItem('wanderwhiz.pip.v2',JSON.stringify(prefs));}catch{}},[prefs]);
 useEffect(()=>{const resize=()=>setView(viewport());window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);},[]);
 useEffect(()=>()=>{const previous=request.current;request.current=null;previous?.controller.abort();window.clearTimeout(touchOpenTimer.current);},[]);
 useEffect(()=>{
  if(open&&!guided&&!focusWeatherAnswer.current)input.current?.focus({preventScroll:true});
  if(!open&&restoreFocus.current){
   const target=opener.current?.isConnected?opener.current:launcher.current;
   target?.focus({preventScroll:true});restoreFocus.current=false;opener.current=null;
  }
 },[open,guided]);
 useEffect(()=>{
  const list=messageList.current;
  if(list&&(!guided||guidedChat))list.scrollTop=list.scrollHeight;
  if(open&&focusWeatherAnswer.current){
   const answers=list?.querySelectorAll<HTMLElement>('[data-pip-weather-answer]');
   const latest=answers?.[answers.length-1];
   if(latest){focusWeatherAnswer.current=false;latest.focus({preventScroll:true});}
  }
 },[messages,busy,open,guided,guidedChat]);
 const refuseFullTripPlanning=useCallback((turn:string)=>{
  const capacity=fullDeviceTripStorage();
  if(!capacity&&!activeJourneysFull())return false;
  const chinese=/[\u4e00-\u9fff]/.test(turn);
  setQuestion('');
  setMessages(m=>[...m,{role:'You',text:turn},
   {role:'Pip',error:true,text:capacity?pipTripLimitMessage(capacity,{chinese}):activeJourneyLimitMessage({chinese}),
    to:'/trip#trip-plans',action:'Manage trips in My Trip'}]);
  return true;
 },[]);
 const startPlanning=useCallback((location:Destination|null=null,city='',days?:number,turn='Plan a trip',fromCityChat=false,start?:string,choices?:PipPlanningChoices & {destinationCity?:EventCity;departureCity?:string;preferences?:TripPreferences})=>{
  if(guided){
   setOpen(true);
   if(guidedChat){
    setQuestion('');
    setMessages(m=>[...m,{role:'You',text:turn},{role:'Pip',text:'You already have a trip in progress. Finish it or choose Cancel trip planning before starting another guided trip.'}]);
   }
   return;
  }
  if(refuseFullTripPlanning(turn))return;
  const pending=request.current;
  if(pending){
   request.current=null;
   pending.controller.abort();
   setBusy(false);
  }
  travellerUsedPlanTerm.current=false;
  setQuestion(pending?.turn.text??'');
  setGuidedChat(false);
  const confirmed=confirmedChatCity(location)??choices?.destinationCity;
  const label=city||location?.label||'';
  const selected=confirmed&&isSavedTripCity(label,confirmed)?confirmed:undefined;
  setGuided(previous=>({id:(previous?.id??0)+1,city:label,destinationCity:selected,days,fromCityChat,start,choices}));
  setMessages(m=>[...(pending?m.filter(existing=>existing!==pending.turn):m),
   ...(pending?[{role:'Pip' as const,text:'I paused the earlier reply to open trip planning. Your earlier question is still in the chat box.'}]:[]),
   {role:'You',planningStart:true,text:turn}]);
 },[guided,guidedChat,refuseFullTripPlanning]);
 const ask=useCallback(async(text: string,location: Destination | null=null,confirmed=false,typed=false)=>{
  try{localStorage.assertCurrent();}catch{return;}
  const q=text.trim();if(!q||request.current)return;
  const chinese=/[\u4e00-\u9fff]/.test(q);
  if(containsPrivatePipDetail(q)||containsPrivatePipDetail(location?.label)){
   setQuestion(current=>current||q);
   setMessages(m=>[...m,{role:'Pip',error:true,directData:true,text:pipPrivateReply(chinese)}]);return;
  }
  const navigationHelp=pipNavigationHelp(q,pathname,search,localStorage,sessionStorage);
  if(navigationHelp){setQuestion('');setMessages(m=>[...m,{role:'You',text:q},{role:'Pip',...navigationHelp,directData:true,navigationHelp:true}]);return;}
  const shortPlan=q.match(/^(?:(?:please|(?:can|could|would) you)\s+)*(?:(?:help me\s+)?(?:plan|make|create)\s+(?:(?:a|my)\s+)?(?:(\d{1,3})[- ]day\s+)?(?:trip|travel plan))(?:\s+to\s+([\p{L}\p{M} .,'’-]{2,80}))?[.!?]?$/iu);
  const chinesePlan=/^(?:请|帮我|请帮我)?(?:规划|安排|计划)(?:一下)?(?:一次|一趟|我的)?(?:旅行|行程)[。！!？?]?$/u.test(q);
  if(typed&&(shortPlan||chinesePlan)){
   const days=Number(shortPlan?.[1]);
   const typedCity=shortPlan?.[2]?.replace(/[.]+$/,'').trim()||'';
   const selected=confirmedChatCity(location);
   const matches=selected&&(!typedCity||isSavedTripCity(typedCity,selected));
   startPlanning(matches?location:null,matches?location!.label:typedCity,days>=1&&days<=180?days:undefined,q,Boolean(matches));
   return;
  }
  // Saved trips are never a writable model tool. Take the user to the controls they can review.
  if(isSavedPipTripWrite(q)){
   setQuestion('');setMessages(m=>[...m,{role:'You',text:q},{role:'Pip',text:pipSavedTripReply(chinese),directData:true,to:'/trip',action:chinese?'打开行程':'Open My Trip'}]);return;
  }
  const startIndex=conversation.current.map(message=>message.planningStart).lastIndexOf(true);
  const historyAtRequest=startIndex<0?conversation.current:conversation.current.slice(startIndex);
  const eligibleHistory:PlanningTurn[]=historyAtRequest.filter((m,i,all)=>!m.error&&!m.directData&&!containsPrivatePipDetail(m.text)&&
    !(m.role==='You'&&(all[i+1]?.error||all[i+1]?.directData||containsPrivatePipDetail(all[i+1]?.text))))
    .map(m=>({role:m.role==='You'?'user':'assistant',content:m.text.slice(0,500)}));
  // Do not let the local city menu intercept the destination after Pip has
  // explicitly asked for the missing city of a new plan.
  const activePlan=historyAtRequest.at(-1)?.directData?null:pipPlanContinuation(q,eligibleHistory);
  const choices=isPipTripCreationRequest(q)||activePlan?pipPlanningChoices(q,activePlan):{};
  const travel=isPipTripCreationRequest(q)||activePlan?pipTravelRequest(q,activePlan):{destination:undefined,departureCity:undefined,preferences:undefined};
  const simulation=!activePlan&&!isPipTripCreationRequest(q)&&(refersToActiveTrip(q)||readPipTripContext(pathname,search,localStorage,sessionStorage))&&!pipPlaceIntent(q)&&!/\b(?:in|to) [A-Z][a-z]+/u.test(q)?pipSimulationReply(q,pathname,search,localStorage,sessionStorage):null;
  if(simulation){setQuestion('');setMessages(m=>[...m,{role:'You',text:q},{role:'Pip',...simulation,directData:true}]);return;}
  // Actual saved-trip budget/date requests are resolved locally. Never send
  // trip payment records or the selected plan’s private data to an AI.
  if(!activePlan&&!isPipTripCreationRequest(q)&&pipJourneyFactIntent(q)){
   const facts=pipJourneyFacts(q,readPipTripContext(pathname,search,localStorage,sessionStorage),localStorage);
   if(facts){setQuestion('');setMessages(m=>[...m,{role:'You',text:q},{role:'Pip',...facts,directData:true}]);return;}
  }
  const namedCity=typed&&!activePlan&&!conversation.current.at(-1)?.weatherFollowUp?exactDestinationCity(q.replace(/，/g,',')):null;
  const cityLabel=namedCity&&tripCityLabel(namedCity.name,namedCity.country);
  if(namedCity&&cityLabel){
   const cityChoices={label:cityLabel,lat:namedCity.lat,lng:namedCity.lng,city:namedCity};
   const cityName=cityLabel.split(',')[0];
   const intro=namedCity.country==='CN'&&cityName==='Dalian'?'Dalian is a coastal city in northeast China. Think waterfront walks and local seafood.':`Let’s explore ${cityName}. You can look up places to eat, browse sights, or put together a trip plan.`;
   setQuestion('');setDestination(cityChoices);
   setMessages(m=>[...m,{role:'You',text:q},{role:'Pip',text:intro,cityChoices}]);return;
  }
  if((isPipTripCreationRequest(q)||activePlan)&&refuseFullTripPlanning(q))return;
  if(typed&&planTerm.test(q))travellerUsedPlanTerm.current=true;
  const plainTalk=(answer:string)=>travellerUsedPlanTerm.current?answer:everydayPlanWords(answer);
  const rotationKey=smallTalkRotationKey(q);
  const turnIndex=rotationKey?(replyCursor.current[rotationKey]??0):0;
  if(rotationKey)replyCursor.current[rotationKey]=turnIndex+1;
  const local=activePlan?null:smallTalk(q,undefined,turnIndex)||directClock(q,undefined,{allowCatalog:false});if(local){setQuestion('');setMessages(m=>[...m,{role:'You',text:q},{role:'Pip',...local}]);return;}
  const askedForForecastCity=historyAtRequest.at(-1)?.weatherFollowUp;
  let agentQuestion=q;
  const prior=activePlan?boundedPipPlanHistory(activePlan):eligibleHistory.slice(-6);
  const controller=new AbortController(),turn: Message={role:'You',text:q};
  request.current={controller,turn};
  const timer=setTimeout(()=>controller.abort(new DOMException('Pip request deadline','TimeoutError')),PIP_BROWSER_DEADLINE_MS);
  const checkRequest=()=>{if(request.current?.controller!==controller)throw new DOMException('Inactive request','AbortError');if(controller.signal.aborted)throw controller.signal.reason;};
  setQuestion('');setBusy(true);setMessages(m=>[...m,turn]);
  const wantsPlan=Boolean(activePlan)||planRequest(q)||/\b(?:draft|my trip)\b|草稿|我的行程/iu.test(q)||historyAtRequest.filter(m=>m.role==='You').slice(-3).some(m=>planRequest(m.text));
  const selectedForPlan=()=>{
   const selected=confirmedChatCity(location);
   return selected&&(!travel.destination||isSavedTripCity(travel.destination,selected))?selected:undefined;
  };
  const tryAgain=(text: string,showManual=wantsPlan,quotaPaused=false)=>{
   setQuestion(current=>current||q);
   setMessages(m=>[...m,{role:'Pip',error:true,quotaPaused,text,...(showManual?{to:'/trip#trip-starter',action:'Make a plan without Pip',guidedFallback:chinese?'继续手把手规划（不用 AI）':'Continue with guided planning (no AI)',guidedChoices:{...choices,city:selectedForPlan()?location?.label:travel.destination||location?.label,confirmedCity:travel.destination||selectedForPlan()?.name,destinationCity:selectedForPlan(),departureCity:travel.departureCity,preferences:travel.preferences}}:{})}]);
  };
  const quotaNotice=()=>tryAgain(chinese?'Pip 的免费额度暂时用完了，先休息一下。等额度刷新后再试，现有行程不受影响。':'Pip has reached its free limit and is taking a short break. Try again after it refreshes. Your trips aren’t affected.',wantsPlan,true);
  try{
   // A request to plan around lodging in the open saved trip belongs to its
   // reviewed local planner. Do not send hotel details or notes to a model.
   const activeHotelPlan=wantsPlan&&(/\b(?:hotel|accommodation|lodging)\b|酒店|住宿/iu.test(q))&&
    (refersToActiveTrip(q)||/\b(?:my|our) (?:hotel|accommodation|lodging)\b|我的酒店|我的住宿/iu.test(q))?
    readPipTripContext(pathname,search,localStorage,sessionStorage):null;
   if(activeHotelPlan){
    setMessages(m=>[...m,{role:'Pip',directData:true,text:chinese?'可以在当前行程里按已确认的住宿地点安排景点。先看建议，再由你决定是否保存；不发送私人住宿资料给 AI。':'Let’s draft around the confirmed accommodation in your saved trip. Review the places before adding anything; private stay details stay on this device.',to:'/trip/pip/'+encodeURIComponent(activeHotelPlan.tripId)+'?view=plan&page=places&date='+encodeURIComponent(activeHotelPlan.date)+'#trip-pip-actions',action:chinese?'在当前行程继续规划':'Draft in this trip'}]);return;
   }
   const cityClock=await globalClock(q,{signal:controller.signal});
   checkRequest();
   if(cityClock){setMessages(m=>[...m,{role:'Pip',...cityClock}]);return;}
   const exchange=await directExchangeRate(q,{signal:controller.signal});
   checkRequest();
   if(exchange){setMessages(m=>[...m,{role:'Pip',...exchange}]);return;}
   const agendaRequest=pipAgendaRequest(q);
   if(agendaRequest){
    const agenda=await directAgenda(q,{signal:controller.signal,selectedCity:location?.label,
     trip:agendaRequest.trip?readPipTripContext(pathname,search,localStorage,sessionStorage):null});
    checkRequest();
    if(agenda){setMessages(m=>[...m,{role:'Pip',...agenda,directData:true}]);return;}
   }
   const activeIntent=pipPlaceIntent(q);
   const shortCityReply=askedForForecastCity&&!activeIntent&&/^[\p{L}\p{M} .'’,-]{2,70}$/u.test(q)&&q.split(/\s+/).length<=5;
   const intent=activeIntent||(shortCityReply?{kind:'weather' as const,query:q}:null);
   if(shortCityReply)agentQuestion=askedForForecastCity!;
   if(intent&&!confirmed){
    const candidates=await searchCities(intent.query,controller.signal);
    checkRequest();
    const countryOnly=candidates.length>0&&candidates.every(city=>city.label.includes(',')&&city.label.split(',').at(-1)?.trim().toLowerCase()===intent.query.toLowerCase());
    if(countryOnly){setMessages(m=>[...m,{role:'Pip',text:chinese?'你想从这个国家的哪座城市开始？':'Which city would you like to start with?',to:'/attractions',action:'Open Explore',...(shortCityReply?{weatherFollowUp:agentQuestion}:{})}]);return;}
    const matched=candidates.filter(city=>city.label.toLowerCase().startsWith(intent.query.toLowerCase()+',')||city.label.toLowerCase()===intent.query.toLowerCase());
    if(!candidates.length){setMessages(m=>[...m,{role:'Pip',text:chinese?'没找到这个地方。可以告诉我城市和国家吗？':"I couldn't find that place. What city and country did you mean?",to:'/attractions',action:'Open Explore',...(shortCityReply?{weatherFollowUp:agentQuestion}:{})}]);return;}
    if(candidates.length!==1&&matched.length!==1){
     setMessages(m=>[...m,{role:'Pip',text:chinese?'你指的是哪个地方？':'Which place did you mean?',options:(matched.length?matched:candidates).slice(0,5),followUp:agentQuestion,intent:intent.kind}]);return;
    }
    location=matched.length===1?matched[0]:candidates[0];
   }
   const resolved=location;
   if(intent?.kind==='here'&&resolved)setDestination(resolved);
   if(intent?.kind==='here'&&resolved){
    setMessages(m=>[...m,{role:'Pip',text:chinese?`好，接下来我按 ${resolved.label} 来帮你找。`:`Got it. I’ll use ${resolved.label} for this chat.`,...(confirmedChatCity(resolved)?{planCity:resolved}:{}),links:[{to:publicExploreLink(resolved),action:'Open Explore'},{to:publicDestinationLink('/weather',resolved),action:'Check weather'},{to:publicDestinationLink('/events',resolved),action:'Find events'}]}]);return;
   }
   if(intent?.kind==='events'&&resolved){
    setMessages(m=>[...m,{role:'Pip',text:chinese?`来看看 ${resolved.label} 有哪些活动。`:`See what’s on in ${resolved.label}.`,to:publicDestinationLink('/events',resolved),action:'Find events'}]);return;
   }
   if(intent?.kind==='explore'&&resolved){
    setMessages(m=>[...m,{role:'Pip',text:chinese?`可以在地图上看看 ${resolved.label} 的餐饮、景点、住宿和交通。`:`You can browse food, sights, places to stay and transport in ${resolved.label} on the map.`,to:publicExploreLink(resolved),action:'Open Explore'}]);return;
   }
   if(!intent&&wantsNearby(q)){
    const deviceOnly=/\b(?:my actual location|my device location)\b|设备定位|真实位置/iu.test(q);
    if(isNearbyDiscovery(q)&&!planRequest(q)){
     const used=deviceOnly?null:location;
     const name=used&&used.label!=='Current location'?used.label:null;
     const text=name?(chinese?`打开地图看看 ${name} 附近有什么。`:`Open Explore to see what’s near ${name}.`):(chinese?'打开探索地图，允许定位后就能找附近的地方，也可以自己选城市。':'Open Explore to find places near you, or search for any city.');
     setMessages(m=>[...m,{role:'Pip',text,to:publicExploreLink(used,/food|restaurant|cafe|餐厅/i.test(q)?'food':undefined),action:'Open Explore'}]);return;
    }
    const explicitDevice=deviceOnly||/\b(?:near me|where i am|my location|my area|weather here|forecast here)\b|我这儿|我这里|我所在/iu.test(q);
    if(deviceOnly||(!location&&explicitDevice))location=await getPipLocalPosition(navigator.geolocation,controller.signal);
    checkRequest();
    if(!location&&explicitDevice){setMessages(m=>[...m,{role:'Pip',text:chinese?'我没能获取你的位置。你想查哪个城市？':"I couldn't get your location. Which city should I look up?"}]);return;}
   }
   checkRequest();
   const scopedWeather=isDirectWeather(agentQuestion),tripContext=(!intent||intent.kind==='weather')&&!asksDeviceLocation(q)?
    readPipTripContext(pathname,search,localStorage,sessionStorage):null;
   const tripCity=tripContext?.city;
   // Scope implicit requests to the open trip, not private notes or unrelated chat.
   const useTripCity=tripCity&&!intent&&(!location||refersToActiveTrip(q));
   const selectedTripDate=useTripCity&&scopedWeather&&!hasPipWeatherTime(agentQuestion)?tripContext?.date:undefined;
   if(useTripCity&&scopedWeather)location={lat:tripCity.lat,lng:tripCity.lng,label:tripCity.name};
   if(tripContext&&tripCity&&!intent&&refersToActiveTrip(q)&&!hasPipWeatherTime(q)&&/\b(?:events|concerts|what(?:['’]s| is) on)\b|活动|演出/iu.test(q)){
    setMessages(m=>[...m,{role:'Pip',text:chinese?`看看 ${tripCity.name} 在 ${tripContext.date} 有哪些活动。`:`See the listed events in ${tripCity.name} for ${tripContext.date}.`,to:tripDiscoveryLink('/events',tripCity,tripContext.date,tripContext.tripId),action:'Find events'}]);return;
   }
   if(isDirectWeather(agentQuestion)&&!location){
    setMessages(m=>[...m,{role:'Pip',text:chinese?'你想查哪个城市的天气？':'Which city would you like the forecast for?',weatherFollowUp:agentQuestion}]);return;
   }
   // Exact forecast questions use the server's data-only path, not a model.
   if(!scopedWeather&&Date.now()<freeQuotaUntil.current){quotaNotice();return;}
   const res=await fetch(process.env.REACT_APP_AGENT_URL||'/api/travel-agent',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:agentQuestion.slice(0,500),location:location?{label:location.label,lat:location.lat,lng:location.lng}:null,history:prior,...(selectedTripDate?{tripDate:selectedTripDate}:{})}),signal:controller.signal});
   const data: unknown=await res.json().catch(()=>({}));
   try{localStorage.assertCurrent();}catch{return;}
   checkRequest();
   if(res.status===429&&typeof data==='object'&&data!==null&&'code' in data&&data.code==='free_quota_paused'){
    const waitSeconds=Number(res.headers.get('Retry-After'));
    if(Number.isSafeInteger(waitSeconds)&&waitSeconds>0&&waitSeconds<=2*86_400)freeQuotaUntil.current=Date.now()+waitSeconds*1000;
    quotaNotice();
    return;
   }
   if(!res.ok||typeof data!=='object'||data===null||!('answer' in data)||typeof data.answer!=='string')throw Object.assign(Error('Chat unavailable'),{status:res.status});
   if('itineraryIncomplete' in data&&data.itineraryIncomplete){tryAgain(plainTalk(data.answer),true);return;}
   const reply: Message={role:'Pip',text:looksLikeToolCall(data.answer)?"I couldn't get a reliable answer just now. Could you try again?":plainTalk(data.answer)};
   if('itinerary' in data&&data.itinerary){
    try{
     if(typeof data.itinerary!=='object'||choices.needsDateClarification||choices.needsPartyClarification||choices.needsBudgetClarification||choices.needsCurrencyClarification)throw Error('Invalid itinerary');
     const checked=validateItinerary({...data.itinerary,source:undefined,conversation:[]});
     if(choices.days!==undefined&&checked.days.length!==choices.days||!matchesRequestedDestination(travel.destination,checked.destination))throw Error('Draft differs from the requested destination or dates.');
     const created=applyDietaryConstraint(applyExplicitPipChoices({...checked,departureCity:travel.departureCity},choices),travel.preferences);
     const selected=selectedForPlan();
     const kept=keepPipDraft({...created,destination:tripCityLabel(created.destination,selected?.country)||created.destination,...(selected&&isSavedTripCity(created.destination,selected)?{destinationCity:selected}:{})},'chat',travel.preferences,undefined,true,localStorage,travel.departureCity,{protectedIds:[]});
     const to=pipDraftUrl(kept.id);
     countUsage('pip_plan_ready');
     setMessages(m=>[...m,{role:'Pip',text:'Your draft is ready in My Trip.',to,action:'Review your trip'}]);
     if(openNow.current&&currentPath.current===pathname){setOpen(false);setSettings(false);navigate(to);}
     return;
    }catch{tryAgain("I couldn't finish your plan. Send your request again and I'll give it another go.",true);return;}
   }
   if(wantsPlan&&(activePlan||isPipTripCreationRequest(q))){
    reply.guidedFallback=chinese?'继续填写旅行计划（不用 AI）':'Continue with guided planning (no AI)';
    reply.guidedChoices={...choices,city:selectedForPlan()?location?.label:travel.destination||location?.label,confirmedCity:travel.destination||selectedForPlan()?.name,destinationCity:selectedForPlan(),departureCity:travel.departureCity,preferences:travel.preferences};
   }
   setMessages(m=>[...m,reply]);
  }catch(e){
   if(request.current?.controller!==controller)return;
   const support=offlineMoodReply(q);if(support){setMessages(m=>[...m,{role:'Pip',text:support}]);return;}
   const status=typeof e==='object'&&e!==null&&'status' in e?e.status:undefined;
   const timedOut=status===504||controller.signal.aborted;
   tryAgain(timedOut?(wantsPlan?(chinese?'这次没等到行程草稿，没保存任何东西。你可以直接打开表单继续。':'No trip draft came back, and nothing was saved. You can continue with the trip form.'):(chinese?'这次等得太久，没收到回复。你的问题还在输入框里。':'This took too long and no reply came back. Your message is still in the box.')):
    status===429?(chinese?'现在有点忙，请稍等一分钟再试。':'Pip is busy right now. Wait a minute before trying again.'):
    status===403?(chinese?'请在单独的标签页打开 WanderWhiz，再发一次。':'Open WanderWhiz in its own tab and send your message again.'):
    wantsPlan?(chinese?'这次没能完成行程草稿。你可以再试一次，或手动安排。':'I couldn’t finish your plan. Send your request again and I’ll give it another go.'):
    chinese?'这次没能答上来。你可以再发一次。':'I couldn’t answer just now. Send your message again and I’ll try again.');
  }
  finally{clearTimeout(timer);if(request.current?.controller===controller){request.current=null;setBusy(false);}}
 },[refuseFullTripPlanning,startPlanning,pathname,search,navigate]);
 useEffect(()=>{
  const show=(e:Event)=>{
   const detail=e instanceof CustomEvent?e.detail as PipOpenDetail|null:null;
   opener.current=detail?.trigger??null;
   update({panel:null});setOpen(true);
   if(detail?.intent==='plan-new-trip'){
    startPlanning(detail.location||null,detail.location?.label||'',undefined,'Plan a trip',Boolean(confirmedChatCity(detail.location)));
   }else if(detail?.weatherTip){
    focusWeatherAnswer.current=true;
    setSettings(false);
    if(detail.location)setDestination(detail.location);
    if(guided)setGuidedChat(true);
    // The Weather page already has the forecast. Answer even if chat AI is unavailable.
    const {title,text}=detail.weatherTip;
    setMessages(m=>[...m,{role:'You',text:title},{role:'Pip',text,weatherAnswer:true}]);
   }else {
    if(detail?.location)setDestination(detail.location);
    if(detail?.question)ask(detail.question,detail.location||null);
   }
  };
  window.addEventListener('pip-open',show);
  return()=>window.removeEventListener('pip-open',show);
 },[ask,guided,startPlanning,update]);
 const stopWaiting=()=>{
  const pending=request.current;if(!pending)return;
  request.current=null;pending.controller.abort();setBusy(false);
  // Remove the unfinished turn; add it back to the input for editing or retry.
  setQuestion(q=>q||pending.turn.text);setMessages(m=>m.filter(turn=>turn!==pending.turn));
  input.current?.focus();
 };
 const close=()=>{restoreFocus.current=true;setOpen(false);setSettings(false);};
 // A narrow screen cannot meaningfully show both the assistant and the new page.
 // Keep the conversation/draft, dismiss only the floating surface after a plain link activation.
 const followLink=(event:React.MouseEvent<HTMLAnchorElement>,always=false)=>{
  if(event.button!==0||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
  if(always)close();
  else if(view.width<=760){restoreFocus.current=false;opener.current=null;setOpen(false);setSettings(false);}
 };
 useEffect(()=>{if(!open)return;const escape=(e: KeyboardEvent)=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){restoreFocus.current=true;setOpen(false);setSettings(false);}};window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape);},[open]);
 const launchSize=view.width<=760?54:76;
 const launchBox={width:launchSize,height:launchSize},panelBox={width:Math.max(1,Math.min(384,view.width-16)),height:Math.max(1,Math.min(520,view.height-16))};
 // Keep an untouched mobile launcher in the header gap, away from map,
 // calendar and form controls. A deliberate drag (including legacy saved
 // positions) still takes priority and is not rewritten.
 const mobileHome=view.width>=320&&view.width<=760?{x:view.width-112,y:10}:null;
 // Avoid the decorative home hero caption on an untouched desktop placement.
 const [homeAtTop,setHomeAtTop]=useState(()=>window.scrollY<40);
 useEffect(()=>{if(pathname!=='/'||prefs.launcher||view.width<=760)return;const read=()=>setHomeAtTop(window.scrollY<40);read();window.addEventListener('scroll',read,{passive:true});return()=>window.removeEventListener('scroll',read);},[pathname,prefs.launcher,view.width]);
 const desktopHome=pathname==='/'&&homeAtTop&&view.width>760?{x:view.width-launchSize-8,y:view.height-launchSize-72}:null;
 const freeLaunch=clampPosition(prefs.launcher??mobileHome??desktopHome,view,launchBox);
 const anchor={x:freeLaunch.x+panelBox.width<=view.width-8?freeLaunch.x:freeLaunch.x+launchBox.width-panelBox.width,y:freeLaunch.y+launchBox.height+8+panelBox.height<=view.height-8?freeLaunch.y+launchBox.height+8:freeLaunch.y-panelBox.height-8};
 const freePanel=clampPosition(prefs.panel||anchor,view,panelBox);
 const panelStyle: PipStyle={'--pip-size':prefs.size+'%',...(prefs.dock==='float'?{left:freePanel.x,top:freePanel.y,width:panelBox.width,height:panelBox.height}:{})};
 const launcherStyle: PipStyle={'--pip-launch-size':launchSize+'px',...(prefs.dock==='float'?{left:freeLaunch.x,top:freeLaunch.y}:{})};
 function startDrag(e: ReactPointerEvent<HTMLElement>,kind: DragTarget){
  if(e.button!==0||!e.isPrimary)return;
  window.clearTimeout(touchOpenTimer.current);
  const el=kind==='launcher'?launcher.current:panel.current;
  if(!el)return;
  const rect=el.getBoundingClientRect();
  suppressClick.current=false;gesture.current={kind,id:e.pointerId,x:e.clientX,y:e.clientY,left:rect.left,top:rect.top,width:rect.width,height:rect.height,moved:false};e.currentTarget.setPointerCapture(e.pointerId);
 }
 function moveDrag(e: ReactPointerEvent<HTMLElement>){
  const g=gesture.current;if(!g||g.id!==e.pointerId)return;
  const dx=e.clientX-g.x,dy=e.clientY-g.y;
  if(!g.moved&&Math.hypot(dx,dy)<6)return;
  g.moved=true;suppressClick.current=true;setDragging(true);
  const point=clampPosition({x:g.left+dx,y:g.top+dy},viewport(),{width:g.width,height:g.height});
  update({dock:'float',[g.kind]:point});
 }
 function openLauncher(){window.clearTimeout(touchOpenTimer.current);opener.current=null;update({panel:null});setOpen(true);}
 function endDrag(e:ReactPointerEvent<HTMLElement>,released=false){
  const g=gesture.current;
  if(!g||g.id!==e.pointerId)return;
  gesture.current=null;setDragging(false);
  if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
  // Keep the launcher mounted for the native click so the same tap cannot hit a control behind it.
  if(released&&g.kind==='launcher'&&e.pointerType==='touch'&&!g.moved&&Math.hypot(e.clientX-g.x,e.clientY-g.y)<6)
   touchOpenTimer.current=window.setTimeout(openLauncher,350);
 }
 function moveKey(e: ReactKeyboardEvent<HTMLElement>,kind: DragTarget){if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const el=kind==='launcher'?launcher.current:panel.current;if(!el)return;const rect=el.getBoundingClientRect();const step=e.shiftKey?48:16;const point=clampPosition({x:rect.left+(e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0),y:rect.top+(e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0)},viewport(),{width:rect.width,height:rect.height});update({dock:'float',[kind]:point});}
 const handlers=(kind: DragTarget)=>({onPointerDown:(e: ReactPointerEvent<HTMLElement>)=>startDrag(e,kind),onPointerMove:moveDrag,onPointerUp:(e:ReactPointerEvent<HTMLElement>)=>endDrag(e,true),onPointerCancel:(e:ReactPointerEvent<HTMLElement>)=>endDrag(e),onLostPointerCapture:(e:ReactPointerEvent<HTMLElement>)=>endDrag(e),onKeyDown:(e: ReactKeyboardEvent<HTMLElement>)=>moveKey(e,kind)});
 const launch=<button ref={launcher} className={'pip-launch pip-launch-'+prefs.dock} style={launcherStyle} aria-label="Ask Pip" title="Ask Pip" {...handlers('launcher')} onClick={e=>{if(suppressClick.current&&e.detail!==0){suppressClick.current=false;return;}openLauncher();}}><span className="pip-bob" style={{animation:'none'}}><PipSpatial size={view.width<=760?49:70}/></span></button>;
 return <div className={onAgenda?'pip-layout pip-layout-agenda':'pip-layout'}><div className="pip-content">{children}</div>{(open||guided)?<aside ref={panel} className={'pip-panel pip-'+prefs.dock} style={open?panelStyle:{...panelStyle,display:'none'}} hidden={!open} aria-label="Pip travel assistant">
 <header><div className="pip-panel-name"><PipMascot/><strong>Pip · Your travel buddy</strong></div><button className="pip-move" aria-label="Move Pip panel" title="Drag anywhere or use arrow keys" {...handlers('panel')}>⠿</button><button aria-label="Pip settings" aria-expanded={settings} onClick={()=>setSettings(s=>!s)}>⚙</button><button aria-label="Minimise Pip" onClick={close}>−</button></header>
 {settings&&<div className="pip-settings"><label className="pip-greeting-toggle"><input type="checkbox" checked={greetings} onChange={e=>setGreetings(e.target.checked)}/> Friendly greetings</label><small>Drag Pip or its chat window anywhere. Use arrow keys to move it. Your position is saved on this device.</small></div>}
 <div className="pip-messages" ref={messageList}>
 {guided&&<><PipTripQuestions key={guided.id} initialCity={guided.city} initialDestinationCity={guided.destinationCity} initialDays={guided.days} fromCityChat={guided.fromCityChat} initialStart={guided.start??guided.choices?.startDate} confirmedChat={Boolean(guided.choices)} initialDepartureCity={guided.choices?.departureCity} initialNights={guided.choices?.nights} initialTravelerCount={guided.choices?.travelerCount} initialBudget={guided.choices?.budget} initialBudgetMode={guided.choices?.mode} initialBudgetScope={guided.choices?.scope} initialPreferences={guided.choices?.preferences}
  onClose={()=>{setGuided(null);if(opener.current)close();}} onSave={id=>{setGuided(null);setOpen(false);setSettings(false);setMessages(m=>[...m,{role:'Pip',text:'Your draft is ready in My Trip.',to:pipDraftUrl(id),action:'Review your trip'}]);}}/>
  <button type="button" className="pip-guided-chat" aria-expanded={guidedChat} onClick={()=>setGuidedChat(value=>!value)}>{guidedChat?'Hide chat':'Open chat while planning'}</button></>}
 {(!guided||guidedChat)&&<div aria-live="polite"><p>{greetings?greetingFor(new Date()).text:"Hi! I'm Pip. Let's explore together."}</p>{offer&&messages.length===0&&!guided&&<p><b>Pip:</b> {offer.text} <Link to={offer.to} onClick={event=>followLink(event,true)}>{offer.action}</Link></p>}<div className="pip-quick" aria-label="Chat with Pip"><button type="button" disabled={busy} onClick={()=>ask('Find a feature',destination)}>Find a feature</button>{quickReplies.map(q=><button key={q} disabled={busy} onClick={()=>ask(q,destination)}>{q}</button>)}<button disabled={busy} onClick={()=>{if(pathname==='/'||pathname==='/trip'||pathname==='/trip/pip/preview')startPlanning(destination,destination?.label||'',undefined,'Plan a trip',Boolean(confirmedChatCity(destination)));else {setQuestion(topic);input.current?.focus();}}}>{pathname==='/trip/pip/preview'?'Plan a trip':topic}</button></div>{destination&&<p className="pip-location">Destination: {destination.label}<button onClick={()=>setDestination(null)} aria-label="Clear destination">×</button></p>}{messages.map((m,i)=><p key={i} role={m.quotaPaused?'alert':undefined} tabIndex={m.weatherAnswer?-1:undefined} data-pip-weather-answer={m.weatherAnswer?true:undefined} style={{whiteSpace:'pre-wrap'}}><b>{m.role}: </b>{m.role==='Pip'?String(m.text).split(/(\*\*[^*]+\*\*)/g).map((part,j)=>part.startsWith('**')&&part.endsWith('**')?<strong key={j}>{part.slice(2,-2)}</strong>:<React.Fragment key={j}>{part}</React.Fragment>):m.text}{m.options&&m.options.length>0&&<span className="pip-quick">{m.options.map(city=><button type="button" key={city.label+city.lat} disabled={busy} onClick={()=>ask(m.followUp,city,true)}>{city.label}</button>)}</span>}{m.cityChoices&&<span className="pip-city-choices" role="group" aria-label={'Explore '+m.cityChoices.label}><Link to={publicExploreLink(m.cityChoices,'food')} onClick={event=>followLink(event,true)}>Find food</Link><Link to={publicExploreLink(m.cityChoices)} onClick={event=>followLink(event,true)}>See sights</Link><button type="button" disabled={busy} onClick={()=>startPlanning(m.cityChoices!,m.cityChoices!.label,undefined,'Plan with Pip',true)}>Plan with Pip</button></span>}{m.planCity&&<span className="pip-quick"><button type="button" disabled={busy} onClick={()=>startPlanning(m.planCity!,m.planCity!.label,undefined,'Plan with Pip',true)}>Plan with Pip</button></span>}{m.guidedFallback&&!messages.slice(i+1).some(next=>next.guidedFallback)&&<span className="pip-quick"><button type="button" disabled={busy} onClick={()=>startPlanning(null,m.guidedChoices?.city||'',m.guidedChoices?.days,m.guidedFallback,Boolean(m.guidedChoices?.confirmedCity),undefined,m.guidedChoices)}>{m.guidedFallback}</button></span>}{m.exchangeRateSource&&<><br/><a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">Rates By Exchange Rate API</a></>}{m.links?.map(link=><React.Fragment key={link.to+":"+link.action}><br/><Link to={link.to} onClick={event=>followLink(event,!!m.navigationHelp)}>{link.action} →</Link></React.Fragment>)}{m.to&&<><br/><Link to={m.to==='/maps'?'/attractions?view=food':m.to} onClick={event=>followLink(event,!!m.navigationHelp||m.to==='/trip#trip-starter'||m.to==='/trip#trip-plans'||!!m.to&&(m.to.startsWith('/trip/pip/')||m.to.startsWith('/trip/draft/')))}>{m.action} →</Link></>}</p>)}{busy&&<><p role="status">{waitingLong?'Still preparing your answer. Your existing trips are safe; nothing is saved automatically.':'Generating… This may take a little longer.'}</p><button type="button" onClick={stopWaiting}>Stop waiting</button></>}<nav className="pip-shortcuts" aria-label="Pip shortcuts"><Link to="/attractions" onClick={followLink}>Explore</Link><Link to="/events" onClick={followLink}>Agenda</Link><Link to="/trip" onClick={followLink}>My Trip</Link></nav></div>}
 </div>
 {(!guided||guidedChat)&&<><form onSubmit={e=>{e.preventDefault();ask(question,destination,false,true);}}><input ref={input} aria-label="Ask Pip" maxLength={500} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Ask Pip…"/><button disabled={busy||!question.trim()}>Send</button></form><small className="pip-privacy">Your messages and chosen destination may be sent to AI services; some free providers may retain or use them to improve models. Keep personal, booking and payment details out of chats.</small></>}</aside>:null}{!open&&launch}<PipGreetings enabled={showGreeting} open={open} dragging={dragging} launcher={launcher} positionKey={JSON.stringify([prefs.dock,prefs.launcher,view])}/></div>;
}
