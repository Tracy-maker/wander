import {lazy,useContext,useLayoutEffect} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {ESSENTIALS_CLOCK_PATH,ESSENTIALS_CURRENCY_PATH,ESSENTIALS_LABEL,ESSENTIALS_PATH,essentialsTool} from '../../utils/travelEssentialsNavigation';
import {TravelEssentialsVisitContext} from '../components/TravelEssentialsVisit';
import Weather from './Weather';
import TimeDisplay from './TimeDisplay';
const Currency=lazy(()=>import('./Currency'));
const tools=[
 {id:'weather',label:'Weather',path:ESSENTIALS_PATH},
 {id:'clock',label:'World Clock',path:ESSENTIALS_CLOCK_PATH},
 {id:'currency',label:'Currency',path:ESSENTIALS_CURRENCY_PATH}
] as const;
export default function TravelEssentials(){
 const route=useLocation(),tool=essentialsTool(route.pathname),visit=useContext(TravelEssentialsVisitContext);
 useLayoutEffect(()=>{if(visit&&tool==='weather')visit.weatherRoute=route;},[route,tool,visit]);
 const switcher=<nav aria-label="Travel Essentials tools" style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:'8px 24px',paddingBottom:12,marginBottom:16,borderBottom:'1px solid var(--ww-line)'}}>
  <span className="ww-kicker">{ESSENTIALS_LABEL}</span>
  <div className="ww-control-segments" style={{inlineSize:'min(100%,30rem)'}}>
   {tools.map(({id,label,path})=>{
    const active=tool===id,restored=id==='weather'?visit?.weatherRoute:undefined;
    return <Link key={id} className="ww-control" data-variant="tab" to={active?{pathname:route.pathname,search:route.search,hash:route.hash}:restored??path}
      state={active?route.state:restored?.state} replace={active} style={{paddingInline:6,minHeight:44,transition:'background-color .2s',...(active?{background:'#e5efe7',color:'var(--ww-dark)',borderColor:'var(--ww-teal)'}:{})}} aria-current={active?'page':undefined}>{label}</Link>;
   })}
  </div>
 </nav>;
 // Each chapter is its real tool, not a decorative introduction or three mounted pages.
 if(tool==='currency')return <Currency switcher={switcher}/>;
 if(tool==='clock')return <TimeDisplay switcher={switcher}/>;
 return <Weather switcher={switcher}/>;
}
