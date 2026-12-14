import {Link} from 'react-router-dom';
import type {tripDateOverlaps} from '../../utils/tripArrival';

export default function TripDateOverlapNotice({overlaps,review=false}:{
 overlaps:ReturnType<typeof tripDateOverlaps>;review?:boolean;
}){
 const conflicts=overlaps.filter(overlap=>!overlap.transfer);
 if(!conflicts.length)return null;
 const sameCityOnly=conflicts.every(item=>item.sameCity);
 return <aside className="ww-trip-inline ww-trip-date-overlap" aria-label="Overlapping trip dates">
  <strong>These trip dates overlap</strong>
  <ul>{conflicts.map(({plan,first,last})=><li key={plan.id}>
   {review?plan.destination:<Link to={'/trip/pip/'+encodeURIComponent(plan.id)}>{plan.destination}</Link>}
   {' · '+first+(first===last?'':' to '+last)}
  </li>)}</ul>
  <p>{sameCityOnly?'These plans are in the same city. You can keep them as alternatives; neither plan replaces the other.':review?'Use the day you arrive in the next city as its start date.':'These dates can’t be used as one continuous trip. Set the next city’s start date to the day you arrive.'}</p>
 </aside>;
}
