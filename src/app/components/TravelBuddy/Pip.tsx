import {countUsage} from '../../../utils/localUsage';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {DeviceTripLimitError,fullDeviceTripStorage,isPipTripCreationRequest,pipTripLimitMessage,validateItinerary,saveItinerary} from '../../../utils/pipItinerary.mjs';
import PipMascot from './PipMascot';
import PipDraftStops from './PipDraftStops';
import PipTripQuestions from './PipTripQuestions';
import {useTrip} from '../TripContext';
import {destinationSavedPlaces,exactDestinationCity,tripCityFormatHint,tripCityLabel} from '../../../utils/itineraryDestination';
import {matchDraftStopFavorites,saveConfirmedStopFavorites} from '../../../utils/itineraryFavorites';
import PipGreetings,{useGreetingPreference} from './PipGreetings';
import {greetingFor} from '../../../utils/pipGreetings.mjs';
import {quickReplies,smallTalk,offlineMoodReply,smallTalkRotationKey} from '../../../utils/pipSmallTalk.mjs';
import {directClock,directExchangeRate,globalClock,looksLikeToolCall} from '../../../utils/pipDirectTools.mjs';
import {clampPosition,readPipPreferences} from '../../../utils/pipPosition.mjs';
import {searchCities} from '../../../utils/mapProviders.mjs';
import {asksDeviceLocation,hasPipWeatherTime,readPipTripContext,refersToActiveTrip} from '../../../utils/pipTripContext';
import {sharedTripStart} from '../../../utils/tripArrival';
import {tripDiscoveryLink} from '../../../utils/discoveryTrip';
import {isDirectWeather,pipPlaceIntent,wantsNearby,isNearbyDiscovery,publicExploreLink,publicDestinationLink,getPipLocalPosition} from '../../../utils/pipDestination.mjs';
import type {CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode} from 'react';
import type {ItineraryDraft} from '../../../utils/pipItinerary.mjs';
import type {PipPreferences} from '../../../utils/pipPosition.mjs';
type Destination = {lat: number; lng: number; label: string};
type Message = {role: 'You' | 'Pip'; text: string; planningStart?: boolean; cityChoices?: Destination; error?: boolean; to?: string; action?: string; weatherFollowUp?: string; links?: {to: string; action: string}[]} & (
 {options: Destination[]; followUp: string; intent: NonNullable<ReturnType<typeof pipPlaceIntent>>['kind']}
 | {options?: never; followUp?: never; intent?: never}
);
type PipOpenDetail = {intent?: 'plan-new-trip'; question?: string; location?: Destination | null; trigger?: HTMLElement};
type PipStyle = CSSProperties & {'--pip-size'?: string; '--pip-launch-size'?: string};
type DragTarget = 'launcher' | 'panel';
type DragGesture = {kind: DragTarget; id: number; x: number; y: number; left: number; top: number; width: number; height: number; moved: boolean};
const topics: Record<string,string>={'/':'Plan a trip','/maps':'Find local food','/attractions':'Discover things to do','/weather':'What should I pack?','/events':'Find events','/time':'Understand local time','/trip':'Plan my trip'};
const planRequest=(text: string)=>/\b(?:itinerary|(?:plan|make|create).{0,45}(?:trip|travel)|travel plan)\b|行程|旅行计划/i.test(text);
const savedTripWrite=(s: string)=>/^(?:(?:please|can you|could you|would you)\s+)*(?:delete|remove|cancel|edit|change|rename|update|move|reorder|add).{0,60}\b(?:my|the)\s+(?:saved\s+)?(?:plan|trip|itinerary)\b|^(?:(?:请|帮我|麻烦你)\s*)?(?:删(?:除|掉)?|修改|更改|取消|重排|编辑).{0,24}(?:已保存|我的).{0,12}(?:行程|旅行|计划)/iu.test(s);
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
 const {trip,setTrip}=useTrip();
 const navigate=useNavigate(),savingChatDraft=useRef(false);
 const {pathname,search}=useLocation(),topic=pathname==='/attractions'&&new URLSearchParams(search).get('view')==='food'?topics['/maps']:topics[pathname]||'Explore a destination';
 const [prefs,setPrefs]=useState(()=>readPipPreferences(window.localStorage));
 const [view,setView]=useState(viewport),[open,setOpen]=useState(false),[settings,setSettings]=useState(false);
 const [greetings,setGreetings]=useGreetingPreference(),[dragging,setDragging]=useState(false);
 const [draft,setDraft]=useState<ItineraryDraft | null>(null),[saveError,setSaveError]=useState<string | DeviceTripLimitError>('');
 const [draftCountry,setDraftCountry]=useState('');
 const draftLocation=draft&&(tripCityLabel(draft.destination)||tripCityLabel(draft.destination+', '+draftCountry));
 const draftConflicts=Boolean(draft&&draftLocation&&sharedTripStart(window.localStorage,draftLocation,draft.startDate).cities.length);
 const [question,setQuestion]=useState(''),[messages,setMessages]=useState<Message[]>([]),[busy,setBusy]=useState(false),[destination,setDestination]=useState<Destination | null>(null);
 const [guided,setGuided]=useState<{id:number;city:string;days?:number;fromCityChat?:boolean;start?:string}|null>(null);
 const [guidedChat,setGuidedChat]=useState(false);
 const opener=useRef<HTMLElement|null>(null);
 const touchOpenTimer=useRef<number>();
 const conversation=useRef<Message[]>([]);
 const replyCursor=useRef<Partial<Record<NonNullable<ReturnType<typeof smallTalkRotationKey>>,number>>>({});
 const travellerUsedPlanTerm=useRef(false);
 useEffect(()=>{conversation.current=messages;},[messages]);
 const request=useRef<{controller: AbortController; turn: Message} | null>(null),gesture=useRef<DragGesture | null>(null),suppressClick=useRef(false),panel=useRef<HTMLElement>(null),launcher=useRef<HTMLButtonElement>(null),input=useRef<HTMLInputElement>(null),messageList=useRef<HTMLDivElement>(null),restoreFocus=useRef(false);
 const update=useCallback((patch: Partial<PipPreferences>)=>setPrefs(old=>({...old,...patch})),[]);
 useEffect(()=>{try{localStorage.setItem('wanderwhiz.pip.v2',JSON.stringify(prefs));}catch{}},[prefs]);
 useEffect(()=>{const resize=()=>setView(viewport());window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);},[]);
 useEffect(()=>()=>{const previous=request.current;request.current=null;previous?.controller.abort();window.clearTimeout(touchOpenTimer.current);},[]);
 useEffect(()=>{
  if(open&&!guided)input.current?.focus({preventScroll:true});
  if(!open&&restoreFocus.current){
   const target=opener.current?.isConnected?opener.current:launcher.current;
   target?.focus({preventScroll:true});restoreFocus.current=false;opener.current=null;
  }
 },[open,guided]);
 useEffect(()=>{if(!guided&&messageList.current)messageList.current.scrollTop=messageList.current.scrollHeight;},[messages,busy,open,guided]);
 const refuseFullTripPlanning=useCallback((turn:string)=>{
  const capacity=fullDeviceTripStorage();
  if(!capacity)return false;
  setQuestion('');
  setMessages(m=>[...m,{role:'You',text:turn},
   {role:'Pip',error:true,text:pipTripLimitMessage(capacity,{chinese:/[\u4e00-\u9fff]/.test(turn)}),
    to:'/trip#trip-plans',action:'Manage trips in My Trip'}]);
  return true;
 },[]);
 const startPlanning=useCallback((location:Destination|null=null,city='',days?:number,turn='Plan a trip',fromCityChat=false,start?:string)=>{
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
  setQuestion(pending?.turn.text??'');setSaveError('');
  setGuidedChat(false);
  setGuided(previous=>({id:(previous?.id??0)+1,city:city||location?.label||'',days,fromCityChat,start}));
  setMessages(m=>[...(pending?m.filter(existing=>existing!==pending.turn):m),
   ...(pending?[{role:'Pip' as const,text:'I paused the earlier reply to open trip planning. Your earlier question is still in the chat box.'}]:[]),
   {role:'You',planningStart:true,text:turn}]);
 },[guided,guidedChat,refuseFullTripPlanning]);
 const ask=useCallback(async(text: string,location: Destination | null=null,confirmed=false,typed=false)=>{
  const q=text.trim();if(!q||request.current)return;
  const shortPlan=q.match(/^(?:(?:please|(?:can|could|would) you)\s+)*(?:(?:help me\s+)?(?:plan|make|create)\s+(?:(?:a|my)\s+)?(?:(\d{1,3})[- ]day\s+)?(?:trip|travel plan))(?:\s+to\s+([\p{L}\p{M} .,'’-]{2,80}))?[.!?]?$/iu);
  const chinesePlan=/^(?:请|帮我|请帮我)?(?:规划|安排|计划)(?:一下)?(?:一次|一趟|我的)?(?:旅行|行程)[。！!？?]?$/u.test(q);
  if(typed&&(shortPlan||chinesePlan)){
   const days=Number(shortPlan?.[1]);
   startPlanning(null,shortPlan?.[2]?.replace(/[.]+$/,'').trim()||'',days>=1&&days<=180?days:undefined,q);
   return;
  }
  const chinese=/[\u4e00-\u9fff]/.test(q);
  // Saved trips are never a writable model tool. Take the user to the controls they can review.
  if(savedTripWrite(q)){
   setQuestion('');setMessages(m=>[...m,{role:'You',text:q},{role:'Pip',text:chinese?'我没有改动已保存的行程。你可以到 My Trip 看清楚再修改。':'I haven’t changed your saved trip. You can review and edit it in My Trip.',to:'/trip',action:chinese?'打开行程':'Open My Trip'}]);return;
  }
  const namedCity=typed&&!conversation.current.at(-1)?.weatherFollowUp?exactDestinationCity(q.replace(/，/g,',')):null;
  const cityLabel=namedCity&&tripCityLabel(namedCity.name,namedCity.country);
  if(namedCity&&cityLabel){
   const cityChoices={label:cityLabel,lat:namedCity.lat,lng:namedCity.lng};
   const cityName=cityLabel.split(',')[0];
   const intro=namedCity.country==='CN'&&cityName==='Dalian'?'Dalian is a coastal city in northeast China. Think waterfront walks and local seafood.':`Let’s explore ${cityName}. You can look up places to eat, browse sights, or put together a trip plan.`;
   setQuestion('');setDestination(cityChoices);
   setMessages(m=>[...m,{role:'You',text:q},{role:'Pip',text:intro,cityChoices}]);return;
  }
  if(isPipTripCreationRequest(q)&&refuseFullTripPlanning(q))return;
  if(typed&&planTerm.test(q))travellerUsedPlanTerm.current=true;
  const plainTalk=(answer:string)=>travellerUsedPlanTerm.current?answer:everydayPlanWords(answer);
  const rotationKey=smallTalkRotationKey(q);
  const turnIndex=rotationKey?(replyCursor.current[rotationKey]??0):0;
  if(rotationKey)replyCursor.current[rotationKey]=turnIndex+1;
  const local=smallTalk(q,undefined,turnIndex)||directClock(q);if(local){setQuestion('');setMessages(m=>[...m,{role:'You',text:q},{role:'Pip',...local}]);return;}
  const startIndex=conversation.current.map(message=>message.planningStart).lastIndexOf(true);
  const historyAtRequest=startIndex<0?conversation.current:conversation.current.slice(startIndex);
  const askedForForecastCity=historyAtRequest.at(-1)?.weatherFollowUp;
  let agentQuestion=q;
  const prior=historyAtRequest.filter((m,i,all)=>!m.error&&!(m.role==='You'&&all[i+1]?.error)).slice(-6).map(m=>({role:m.role==='You'?'user':'assistant',content:m.text.slice(0,500)}));
  const controller=new AbortController(),turn: Message={role:'You',text:q};
  request.current={controller,turn};
  const timer=setTimeout(()=>controller.abort(new DOMException('Pip request deadline','TimeoutError')),30000);
  const checkRequest=()=>{if(request.current?.controller!==controller)throw new DOMException('Inactive request','AbortError');if(controller.signal.aborted)throw controller.signal.reason;};
  setQuestion('');setBusy(true);setMessages(m=>[...m,turn]);
  const wantsPlan=planRequest(q)||/\b(?:draft|my trip)\b|草稿|我的行程/iu.test(q)||historyAtRequest.filter(m=>m.role==='You').slice(-3).some(m=>planRequest(m.text));
  const tryAgain=(text: string,showManual=wantsPlan)=>{
   setQuestion(current=>current||q);
   setMessages(m=>[...m,{role:'Pip',error:true,text,...(showManual?{to:'/trip#trip-starter',action:'Make a plan without Pip'}:{})}]);
  };
  try{
   const cityClock=await globalClock(q,{signal:controller.signal});
   checkRequest();
   if(cityClock){setMessages(m=>[...m,{role:'Pip',...cityClock}]);return;}
   const exchange=await directExchangeRate(q,{signal:controller.signal});
   checkRequest();
   if(exchange){setMessages(m=>[...m,{role:'Pip',...exchange}]);return;}
   const activeIntent=pipPlaceIntent(q);
   const shortCityReply=askedForForecastCity&&!activeIntent&&/^[\p{L}\p{M} .'’,-]{2,70}$/u.test(q)&&q.split(/\s+/).length<=5;
   const intent=activeIntent||(shortCityReply?{kind:'weather' as const,query:q}:null);
   if(shortCityReply)agentQuestion=askedForForecastCity!;
   if(intent&&!confirmed){
    let candidates=await searchCities(intent.query,controller.signal);
    if(!candidates.length&&intent.query.includes(',')){
     const [city,...rest]=intent.query.split(',');const qualifier=rest.join(',').trim().toLowerCase();
     if(city.trim()&&qualifier)candidates=(await searchCities(city.trim(),controller.signal)).filter(row=>row.label.toLowerCase().includes(qualifier));
    }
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
    setMessages(m=>[...m,{role:'Pip',text:chinese?`好，接下来我按 ${resolved.label} 来帮你找。`:`Got it. I’ll use ${resolved.label} for this chat.`,links:[{to:publicExploreLink(resolved),action:'Open Explore'},{to:publicDestinationLink('/weather',resolved),action:'Check weather'},{to:publicDestinationLink('/events',resolved),action:'Find events'}]}]);return;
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
    readPipTripContext(pathname,search,window.localStorage,window.sessionStorage):null;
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
   const res=await fetch(process.env.REACT_APP_AGENT_URL||'/api/travel-agent',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:agentQuestion.slice(0,500),location,history:prior,...(selectedTripDate?{tripDate:selectedTripDate}:{})}),signal:controller.signal});
   const data: unknown=await res.json().catch(()=>({}));
   checkRequest();
   if(!res.ok||typeof data!=='object'||data===null||!('answer' in data)||typeof data.answer!=='string')throw Object.assign(Error('Chat unavailable'),{status:res.status});
   if('itineraryIncomplete' in data&&data.itineraryIncomplete){tryAgain(plainTalk(data.answer),true);return;}
   const reply: Message={role:'Pip',text:looksLikeToolCall(data.answer)?"I couldn't get a reliable answer just now. Could you try again?":plainTalk(data.answer)};
   if('itinerary' in data&&data.itinerary){
    try{
     if(typeof data.itinerary!=='object')throw Error('Invalid itinerary');
     const created=validateItinerary({...data.itinerary,conversation:[]});
     setDraftCountry('');
     setDraft({...created,destination:tripCityLabel(created.destination)||created.destination});
     countUsage('pip_plan_ready');
     setSaveError(fullDeviceTripStorage()??'');
    }catch{tryAgain("I couldn't finish your plan. Send your request again and I'll give it another go.",true);return;}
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
 },[refuseFullTripPlanning,startPlanning,pathname,search]);
 useEffect(()=>{const show=(e: Event)=>{const detail=e instanceof CustomEvent?e.detail as PipOpenDetail|null:null;update({panel:null});setOpen(true);if(detail?.intent==='plan-new-trip'){opener.current=detail.trigger??null;startPlanning(detail.location||null);}else {if(detail?.location)setDestination(detail.location);if(detail?.question)ask(detail.question,detail.location||null);}};window.addEventListener('pip-open',show);return()=>window.removeEventListener('pip-open',show);},[ask,startPlanning,update]);
 const stopWaiting=()=>{
  const pending=request.current;if(!pending)return;
  request.current=null;pending.controller.abort();setBusy(false);
  // Remove the unfinished turn; add it back to the input for editing or retry.
  setQuestion(q=>q||pending.turn.text);setMessages(m=>m.filter(turn=>turn!==pending.turn));
  input.current?.focus();
 };
 const close=()=>{restoreFocus.current=true;setOpen(false);setSettings(false);};
 function saveChatDraft(){
  if(!draft||!draftLocation||savingChatDraft.current)return;
  const shared=sharedTripStart(window.localStorage,draftLocation,draft.startDate);
  if(shared.cities.length){
   if(guided){setSaveError('This date overlaps another city. Finish or cancel the trip already open in Pip before reviewing these dates.');return;}
   // Keep the original chat draft; the guided path gathers the missing travel-day details.
   startPlanning(null,draftLocation,draft.days.length,'Review travel day',true,draft.startDate);
   return;
  }
  savingChatDraft.current=true;
  let saved;
  try{
   saved=saveItinerary(window.localStorage,matchDraftStopFavorites({...draft,destination:draftLocation},destinationSavedPlaces(exactDestinationCity(draftLocation),trip.saved)),{allowConfirmedPlaces:true});
  }catch(e){
   savingChatDraft.current=false;
   setSaveError(e instanceof DeviceTripLimitError?e:everydayPlanWords((e instanceof Error&&e.message)||'I couldn’t save that plan. Check whether your browser allows this site to save data.'));
   return;
  }
  const to='/trip/pip/'+encodeURIComponent(saved.id);
  setDraft(null);setSaveError('');
  setMessages(m=>[...m,{role:'Pip',text:'Your trip plan is saved!',to,action:'View my plan'}]);
  // Do not let an optional Favorites write hide an already saved trip.
  try{setTrip(t=>saveConfirmedStopFavorites(t,saved.days.flatMap(day=>day.items),saved.destination));}catch{/* Trip is already saved. */}
  countUsage('pip_plan_saved');
  close();navigate(to,{state:{justSavedTrip:saved.id}});
  queueMicrotask(()=>{savingChatDraft.current=false;});
 }
 useEffect(()=>{if(!open)return;const escape=(e: KeyboardEvent)=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){restoreFocus.current=true;setOpen(false);setSettings(false);}};window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape);},[open]);
 const launchSize=view.width<=760?54:76;
 const launchBox={width:launchSize,height:launchSize},panelBox={width:Math.max(1,Math.min(384,view.width-16)),height:Math.max(1,Math.min(520,view.height-16))};
 const freeLaunch=clampPosition(prefs.launcher,view,launchBox);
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
 const launch=<button ref={launcher} className={'pip-launch pip-launch-'+prefs.dock} style={launcherStyle} aria-label="Ask Pip" title="Chat with Pip · drag anywhere" {...handlers('launcher')} onClick={e=>{if(suppressClick.current&&e.detail!==0){suppressClick.current=false;return;}openLauncher();}}><span className="pip-bob"><PipMascot/></span><span>Ask Pip</span></button>;
 return <div className="pip-layout"><div className="pip-content">{children}</div>{(open||guided)?<aside ref={panel} className={'pip-panel pip-'+prefs.dock} style={open?panelStyle:{...panelStyle,display:'none'}} hidden={!open} aria-label="Pip travel assistant">
 <header><div className="pip-panel-name"><PipMascot/><strong>Pip · Your travel buddy</strong></div><button className="pip-move" aria-label="Move Pip panel" title="Drag anywhere or use arrow keys" {...handlers('panel')}>⠿</button><button aria-label="Pip settings" aria-expanded={settings} onClick={()=>setSettings(s=>!s)}>⚙</button><button aria-label="Minimise Pip" onClick={close}>−</button></header>
 {settings&&<div className="pip-settings"><label className="pip-greeting-toggle"><input type="checkbox" checked={greetings} onChange={e=>setGreetings(e.target.checked)}/> Friendly greetings</label><small>Drag Pip or its chat window anywhere. Use arrow keys to move it. Your position is saved on this device.</small></div>}
 <div className="pip-messages" ref={messageList}>
 {guided&&<><PipTripQuestions key={guided.id} initialCity={guided.city} initialDays={guided.days} fromCityChat={guided.fromCityChat} initialStart={guided.start}
  onClose={()=>{setGuided(null);if(opener.current)close();}} onSave={()=>{if(guided.start)setDraft(null);setGuided(null);close();}}/>
  <button type="button" className="pip-guided-chat" aria-expanded={guidedChat} onClick={()=>setGuidedChat(value=>!value)}>{guidedChat?'Hide chat':'Open chat while planning'}</button></>}
 {(!guided||guidedChat)&&<div aria-live="polite"><p>{greetings?greetingFor(new Date()).text:"Hi! I'm Pip. Let's explore together."}</p><div className="pip-quick" aria-label="Chat with Pip">{quickReplies.map(q=><button key={q} disabled={busy} onClick={()=>ask(q,destination)}>{q}</button>)}<button disabled={busy} onClick={()=>{if(pathname==='/'||pathname==='/trip'||pathname==='/trip/pip/preview')startPlanning();else {setQuestion(topic);input.current?.focus();}}}>{pathname==='/trip/pip/preview'?'Plan a trip':topic}</button></div>{destination&&<p className="pip-location">Destination: {destination.label}<button onClick={()=>setDestination(null)} aria-label="Clear destination">×</button></p>}{messages.map((m,i)=><p key={i} style={{whiteSpace:'pre-wrap'}}><b>{m.role}: </b>{m.role==='Pip'?String(m.text).split(/(\*\*[^*]+\*\*)/g).map((part,j)=>part.startsWith('**')&&part.endsWith('**')?<strong key={j}>{part.slice(2,-2)}</strong>:<React.Fragment key={j}>{part}</React.Fragment>):m.text}{m.options&&m.options.length>0&&<span className="pip-quick">{m.options.map(city=><button type="button" key={city.label+city.lat} disabled={busy} onClick={()=>ask(m.followUp,city,true)}>{city.label}</button>)}</span>}{m.cityChoices&&<span className="pip-city-choices" role="group" aria-label={'Explore '+m.cityChoices.label}><Link to={publicExploreLink(m.cityChoices,'food')} onClick={close}>Find food</Link><Link to={publicExploreLink(m.cityChoices)} onClick={close}>See sights</Link><button type="button" disabled={busy} onClick={()=>startPlanning(m.cityChoices!,m.cityChoices!.label,undefined,'Plan with Pip',true)}>Plan with Pip</button></span>}{m.links?.map(link=><React.Fragment key={link.to}><br/><Link to={link.to}>{link.action} →</Link></React.Fragment>)}{m.to&&<><br/><Link to={m.to==='/maps'?'/attractions?view=food':m.to} onClick={m.to==='/trip#trip-starter'||m.to==='/trip#trip-plans'||m.to.startsWith('/trip/pip/')?close:undefined}>{m.action} →</Link></>}</p>)}{draft&&<section className="ww-panel"><h3>{draftLocation||draft.destination}</h3>{!draftLocation&&<label>Destination country <input value={draftCountry} placeholder="e.g. Australia" onChange={e=>setDraftCountry(e.target.value)}/><small>{tripCityFormatHint}</small></label>}<p>{draft.days.length} days · {draft.currency} {draft.budget} planned budget</p><p>Save once to keep the full trip plan. Stops without a verified location stay in the schedule. This does not book or charge anything.</p><div className="pip-draft-actions"><button type="button" disabled={!draftLocation} onClick={saveChatDraft}>{draftConflicts?'Review travel day':'Save plan'}</button> <button type="button" onClick={()=>{setDraft(null);setSaveError('');}}>Discard</button></div><details><summary>Stay &amp; transport (optional)</summary><label>Accommodation or area <input value={draft.accommodation||''} onChange={e=>{const accommodation=e.target.value;setDraft(d=>d&&{...d,accommodation});}} placeholder="Hotel or neighbourhood"/></label><label>Transport (optional) <input maxLength={100} value={draft.transport||''} onChange={e=>{const transport=e.target.value;setDraft(d=>d&&{...d,transport});}} placeholder="e.g. Flight, then metro"/></label><p>Accommodation and transport are saved for reference; route times are not yet verified.</p></details><PipDraftStops draft={matchDraftStopFavorites({...draft,destination:draftLocation||draft.destination},destinationSavedPlaces(exactDestinationCity(draftLocation||draft.destination),trip.saved))} onConfirm={(dayIndex,stopIndex,stop)=>setDraft(d=>d&&({...d,days:d.days.map((day,i)=>i===dayIndex?{...day,items:day.items.map((item,j)=>j===stopIndex?{...item,place:stop.place}:item)}:day)}))}/></section>}{saveError&&<p role="alert">{typeof saveError==='string'?saveError:<>{pipTripLimitMessage(saveError,{draft:true})} <Link to="/trip#trip-plans" target="_blank" rel="noopener">Manage trips in My Trip (new tab)</Link></>}</p>}{busy&&<><p role="status">Generating… This may take a little longer.</p><button type="button" onClick={stopWaiting}>Stop waiting</button></>}<nav aria-label="Pip shortcuts"><Link to="/attractions">Explore</Link> · <Link to="/events">Agenda</Link> · <Link to="/trip">My Trip</Link></nav></div>}
 </div>
 {(!guided||guidedChat)&&<><form onSubmit={e=>{e.preventDefault();ask(question,destination,false,true);}}><input ref={input} aria-label="Ask Pip" maxLength={500} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Ask Pip…"/><button disabled={busy||!question.trim()}>Send</button></form><small className="pip-privacy">Your recent messages and chosen destination may be sent to AI services that help Pip answer. Do not include private booking or payment details.</small></>}</aside>:null}{!open&&launch}<PipGreetings enabled={greetings} open={open} dragging={dragging} launcher={launcher} positionKey={JSON.stringify([prefs.dock,prefs.launcher,view])}/></div>;
}
