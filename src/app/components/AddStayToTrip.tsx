import {useId,useState} from 'react';
import {Link} from 'react-router-dom';
import {coordinate} from '../../utils/mapData.mjs';
import {discoveryTripDays} from '../../utils/discoveryTrip';
import type {DiscoveryTripDay,DiscoveryTripLocation} from '../../utils/discoveryTrip';
import {readItineraries} from '../../utils/pipItinerary.mjs';
import {validatedStaySearchScope,staySearchRadiusKm} from '../../utils/stayLocation';
import {destinationCountry,exactDestinationCity} from '../../utils/itineraryDestination';
import {distanceKm} from '../../utils/discovery.mjs';
import {readTripLifecycle} from '../../utils/tripLifecycle.mjs';
import {placeItem} from '../../utils/tripPlan.mjs';
import type {MappedPlace} from '../../utils/discovery.mjs';
export default function AddStayToTrip({place,location}:{place:MappedPlace;location:DiscoveryTripLocation}){
 const id=useId(); const [rows,setRows]=useState<DiscoveryTripDay[]|null>(null),[selected,setSelected]=useState('');
 const pin=coordinate(place.latitude,place.longitude),row=rows?.find(r=>r.tripId===selected);
 const catalog=exactDestinationCity(location.name);
 const country=location.country||destinationCountry(location.name)||(catalog&&distanceKm(location,catalog)<20?catalog.country:undefined);
 const scope=!pin||distanceKm(location,pin)<=staySearchRadiusKm?validatedStaySearchScope({...location,country}):null;
 const seed={name:place.name,address:place.address,...(pin?{latitude:pin.lat,longitude:pin.lng}:{}),searchScope:scope??undefined};
 function pick(){const item=placeItem(place,'attraction');if(!item){setRows([]);return;}
 const plans=readItineraries().filter(plan=>readTripLifecycle(plan.id).stage!=='finished');
 const unique=new Map<string,DiscoveryTripDay>();for(const day of discoveryTripDays(plans,item,location))if(!unique.has(day.tripId))unique.set(day.tripId,day);
 // Lodging can be in a later city or country, unlike an activity attached
 // to a specific compatible day. Review dates and location before saving.
 for(const plan of plans)if(!unique.has(plan.id)&&plan.days[0])unique.set(plan.id,{tripId:plan.id,tripName:plan.name+' · '+plan.destination,dayId:plan.days[0].id,date:plan.startDate});
 const next=[...unique.values()];setRows(next);setSelected(next.length===1?next[0].tripId:'');}
 return <div className="ww-detail-actions">{rows===null?<button type="button" className="ww-discovery-trip-open" onClick={pick}>Add to trip</button>:rows.length?<>
 <label htmlFor={id}>Add accommodation to</label><select id={id} value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Choose a trip</option>{rows.map(r=><option key={r.tripId} value={r.tripId}>{r.tripName}</option>)}</select>
 {row&&<><p className="ww-small">Review dates and location for this stay.</p><Link to={'/trip/pip/'+encodeURIComponent(row.tripId)+'?date='+encodeURIComponent(row.date)} state={{accommodationSeed:seed}}>Review accommodation</Link></>}</>:<p className="ww-small">No active trip available. <Link to="/trip#trip-starter">Open My Trip</Link> to start one.</p>}</div>;
}
