import {useEffect,useId,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import type {EditableDay,SavedItinerary} from '../../utils/pipItinerary.mjs';
import {addDays,localDate} from '../../utils/eventCities.mjs';
import type {EventCity} from '../../utils/eventCities.mjs';
import {money,validDay} from '../../utils/tripPlan.mjs';
import type {Expense} from '../../utils/tripPlan.mjs';
import {fetchWeather} from '../../utils/travelWeather.mjs';
import {reviewTripDecisions} from '../../utils/tripDecisions.ts';
import type {DecisionInput} from '../../utils/tripDecisions.ts';
import {DAY_FORECAST_TTL_MS,decisionRainForecast,savedDayDecisionInput} from '../../utils/tripDecisionEvidence.ts';
import type {TimeRepairClock,TimeRepairLife,TimeRepairReview} from '../../utils/tripTimeRepair.ts';
import TripConflictAction from './TripConflictAction';
import './trip-decision-review.css';

type Finding=ReturnType<typeof reviewTripDecisions>[number];
const names:Record<Finding['code'],string>={
 'time-overlap':'Overlapping stop times','time-unknown':'Some times cannot be compared','rain-risk':'Precipitation may affect outdoor stops',
 'weather-unknown':'Weather not verified','over-budget':'Recorded spending is over budget',
 'budget-unknown':'Budget not verified','other-currencies':'Other currencies kept separate',
};
const statuses:Record<Finding['status'],string>={confirmed:'Confirmed issue',risk:'Potential risk',unknown:'Not enough data'};

function Evidence({finding}:{finding:Finding}){
 const e=finding.evidence;
 switch(finding.code){
 case 'time-overlap':return <p><strong>Basis:</strong> {e.firstTime} and {e.secondTime}, as written in the plan.</p>;
 case 'time-unknown':return <p><strong>Basis:</strong> {e.uncheckedStops} stop(s) without comparable times.</p>;
 case 'rain-risk':return <p><strong>Basis:</strong> {e.source} · {e.date} · Peak hourly chance of precipitation: {e.rainProbabilityPercent}%. This is not a whole-day probability or a forecast for the exact stop time.</p>;
 case 'weather-unknown':return <p><strong>Basis:</strong> No matching forecast used for {e.date}.</p>;
 case 'over-budget':{
  const c=String(e.currency);
  return <p><strong>Basis:</strong> {money(Number(e.actualMinor),c)} recorded vs {money(Number(e.budgetMinor),c)} planned ({c}).</p>;
 }
 case 'other-currencies':return <p><strong>Basis:</strong> {e.otherCurrencyReceipts} linked expense(s) outside the budget currency ({e.budgetCurrency}).</p>;
 default:return null;
 }
}

export default function TripDecisionReview({plan,day,date,city,expenses,timeRepair,budgetLink}:{
 plan:SavedItinerary;day:EditableDay;date:string;city:EventCity|null;expenses:readonly Expense[]|null;budgetLink?:string;
 timeRepair?:{life:TimeRepairLife;getClock:()=>TimeRepairClock;onApply:(review:TimeRepairReview)=>boolean};
}){
 const forecastHelp=useId();
 const [weather,setWeather]=useState<{evidence:NonNullable<DecisionInput['forecast']>;expires:number}|null>(null);
 const [weatherNote,setWeatherNote]=useState('');
 const [checking,setChecking]=useState(false);
 const activeRequest=useRef<AbortController|null>(null);
 useEffect(()=>()=>{
  const pending=activeRequest.current;
  activeRequest.current=null;
  pending?.abort();
 },[]);
 useEffect(()=>{
  if(!weather)return;
  const id=window.setTimeout(()=>{setWeather(null);setWeatherNote('The last check expired. You can check the forecast again.');},Math.max(0,weather.expires-Date.now()));
  return()=>window.clearTimeout(id);
 },[weather]);
 // The itinerary keys the panel by destination and day. Never show data from a previous scope.
 const input=savedDayDecisionInput(plan,day,date,city,expenses,weather&&Date.now()<weather.expires?weather.evidence:undefined);
 const hasOutdoor=input.stops.some(stop=>stop.setting==='outdoor');
 const unknownSetting=input.stops.filter(stop=>stop.setting==='unknown').length;
 const forecastsAvailable=city&&validDay(date)?(()=>{const today=localDate(city.zone);return validDay(today)&&date>=today&&date<=addDays(today,6);})():false;
 const findings=reviewTripDecisions(input).filter(finding=>expenses!==null||finding.code!=='budget-unknown');
 const byId=new Map(day.items.map(item=>[item.id,item.title]));

 async function checkForecast(){
  if(!city||activeRequest.current||!forecastsAvailable)return;
  const controller=new AbortController();
  activeRequest.current=controller;
  const timeout=window.setTimeout(()=>{
   if(activeRequest.current!==controller)return;
   activeRequest.current=null;
   controller.abort();
   setChecking(false);
   setWeatherNote('Weather is unavailable. The rest of this review still works.');
  },8000);
  setChecking(true);setWeather(null);setWeatherNote('');
  try{
   const forecast=await fetchWeather(city,controller.signal);
   if(controller.signal.aborted)return;
   const now=new Date();
   const evidence=decisionRainForecast(city,date,forecast,now);
   if(evidence){
    setWeather({evidence,expires:now.getTime()+DAY_FORECAST_TTL_MS});
    setWeatherNote('Forecast checked for '+city.name+' on '+date+'.');
   }else setWeatherNote('The service did not return a usable forecast for this destination and day.');
  }catch{
   if(activeRequest.current===controller)setWeatherNote('Weather is unavailable. The rest of this review still works.');
  }finally{
   window.clearTimeout(timeout);
   if(activeRequest.current===controller){activeRequest.current=null;setChecking(false);}
  }
 }

 return <details className="ww-trip-inline ww-trip-decision-review">
  <summary><span>Check this day’s plan</span><small>Review times, weather and trip spending.</small></summary>
  <p className="ww-small">Check the selected day’s times and weather, plus spending across the trip. Checking works without Pip and does not change your plan. Any time correction needs a preview and your confirmation.</p>
  {hasOutdoor&&<div className="ww-trip-decision-weather">
   {forecastsAvailable?<><button type="button" className="ww-secondary" onClick={()=>void checkForecast()} disabled={checking||!!input.forecast} aria-describedby={forecastHelp}>{checking?'Checking forecast…':input.forecast?'Forecast checked':'Check destination forecast'}</button>
   <p id={forecastHelp} className="ww-small">Checks public city coordinates, not your device location or itinerary.</p></>:
   <p className="ww-small">A selected destination and a date in the next seven forecast days are needed to check weather.</p>}
   {weatherNote&&<p className="ww-small" role="status">{weatherNote}</p>}
  </div>}
  {unknownSetting>0&&<p className="ww-small">{unknownSetting} stop(s) have no known indoor or outdoor setting. You can use the Outdoor or Indoor category when editing a stop.</p>}
  {expenses===null&&<p className="ww-small">Spending records could not be read, so the budget comparison is unavailable.</p>}
  {!findings.length&&<p className="ww-small">No issue was found in the checks with enough information. Unchecked details may still affect your plans.</p>}
  {findings.length>0&&<ul className="ww-trip-decision-findings" aria-label="Review findings">
   {findings.map((finding,index)=><li key={JSON.stringify([finding.code,finding.stopIds??index])}>
    <h3>{names[finding.code]} <span className="ww-small">· {statuses[finding.status]}</span></h3>
    {finding.stopIds?.length&&<p><strong>Stops:</strong> {finding.stopIds.map(id=>byId.get(id)).filter(Boolean).join(' · ')}</p>}
    <p>{finding.reason}</p>
    <Evidence finding={finding}/>
    <p><strong>What you can do:</strong> {finding.options.join(' ')}</p>
    {budgetLink&&(finding.code==='over-budget'||finding.code==='other-currencies'||finding.code==='budget-unknown')&&<Link to={budgetLink}>Open trip budget and spending</Link>}
    {finding.code==='time-overlap'&&timeRepair&&finding.stopIds?.length===2&&
     <TripConflictAction plan={plan} life={timeRepair.life} getClock={timeRepair.getClock} onApply={timeRepair.onApply}
      scope={{dayId:day.id,date,stopIds:[finding.stopIds[0],finding.stopIds[1]]}}/>}
   </li>)}
  </ul>}
 </details>;
}
