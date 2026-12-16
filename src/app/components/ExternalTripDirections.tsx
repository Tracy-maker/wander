import {tripDirectionsFallback,type RouteMode} from '../../utils/routeDirections';
import type {OrderStop} from '../../utils/routeOrder';

export default function ExternalTripDirections({stops,totalStops,mode}:{
 stops:readonly OrderStop[];totalStops:number;mode:RouteMode;
}){
 const fallback=tripDirectionsFallback(stops,totalStops,mode);
 if(!fallback)return null;
 return <div className="ww-route-external-trip">
  <a className="ww-control" data-variant="secondary" href={fallback.href} target="_blank" rel="noopener noreferrer">
   {totalStops===2?'Open directions in Google Maps':fallback.includesAll?'Open whole route in Google Maps':'Open start to finish in Google Maps'}
  </a>
  {!fallback.includesAll&&<p>This link skips intermediate stops. Your full itinerary stays in WanderWhiz.</p>}
  {mode==='transit'&&<p>Check the travel date and time in Google Maps.</p>}
 </div>;
}
