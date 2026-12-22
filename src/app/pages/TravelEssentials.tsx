import {lazy,useContext,useLayoutEffect} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {ESSENTIALS_CLOCK_PATH,ESSENTIALS_CURRENCY_PATH,ESSENTIALS_PATH,essentialsTool} from '../../utils/travelEssentialsNavigation';
import {TravelEssentialsVisitContext} from '../components/TravelEssentialsVisit';
const Weather=lazy(()=>import('./Weather'));
const TimeDisplay=lazy(()=>import('./TimeDisplay'));
const Currency=lazy(()=>import('./Currency'));
const tools=[
 {id:'weather',label:'Weather',path:ESSENTIALS_PATH},
 {id:'clock',label:'World Clock',path:ESSENTIALS_CLOCK_PATH},
 {id:'currency',label:'Currency',path:ESSENTIALS_CURRENCY_PATH}
] as const;
export default function TravelEssentials(){
 const route=useLocation(),tool=essentialsTool(route.pathname),visit=useContext(TravelEssentialsVisitContext);
 useLayoutEffect(()=>{if(visit&&tool==='weather')visit.weatherRoute=route;},[route,tool,visit]);
 const switcher=<nav aria-label="Travel Essentials tools" className="ww-view-tabs ww-essentials-tabs">
   {tools.map(({id,label,path})=>{
    const active=tool===id,restored=id==='weather'?visit?.weatherRoute:undefined;
    return <Link key={id} to={active?{pathname:route.pathname,search:route.search,hash:route.hash}:restored??path}
      state={active?route.state:restored?.state} replace={active} aria-current={active?'page':undefined}>{label}</Link>;
   })}
 </nav>;
 // Each chapter is its real tool, not a decorative introduction or three mounted pages.
 if(tool==='currency')return <Currency switcher={switcher}/>;
 if(tool==='clock')return <TimeDisplay switcher={switcher}/>;
 return <Weather switcher={switcher}/>;
}
