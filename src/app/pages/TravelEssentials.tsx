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
];

export default function TravelEssentials(){
 const route=useLocation();
 const tool=essentialsTool(route.pathname);
 const visit=useContext(TravelEssentialsVisitContext);
 useLayoutEffect(()=>{if(visit&&tool==='weather')visit.weatherRoute=route;},[route,tool,visit]);
 const switcher=<nav aria-label="Travel Essentials tools" style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:'8px 24px',marginBottom:'clamp(1rem,3vw,2rem)',paddingBottom:12,borderBottom:'1px solid var(--ww-line)'}}>
  <div><span className="ww-kicker">{ESSENTIALS_LABEL}</span><p className="ww-small" style={{margin:"3px 0 0"}}>Weather, time and money, wherever you go.</p></div>
  <div className="ww-control-segments" style={{inlineSize:'min(100%,26rem)'}}>
   {tools.map(({id,label,path})=>{
    const active=tool===id;
    const restored=id==='weather'?visit?.weatherRoute:undefined;
    return <Link key={id} className="ww-control" data-variant="tab" to={active?{pathname:route.pathname,search:route.search,hash:route.hash}:restored??path}
      state={active?route.state:restored?.state} replace={active} style={{paddingInline:6,...(active?{background:'#e5efe7',color:'var(--ww-dark)',borderColor:'var(--ww-teal)'}:{})}} aria-current={active?'page':undefined}>{label}</Link>;
   })}
  </div>
 </nav>;
 // Render only the selected tool: unselected tools must not request data or ask for location.
 if(tool==='currency')return <Currency switcher={switcher}/>;
 if(tool==='clock')return <TimeDisplay switcher={switcher}/>;
 return <Weather switcher={switcher}/>;
}
