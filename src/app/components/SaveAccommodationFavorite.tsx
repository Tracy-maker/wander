import {FiHeart} from 'react-icons/fi';
import {useTrip} from './TripContext';
import {matchingLegacyAccommodation,toggleSaved,type SavedPlace} from '../../utils/tripPlan.mjs';

/** On an exact re-observed legacy listing, keep the existing bookmark and links
 *  rather than silently changing its identity or adding a duplicate. */
export default function SaveAccommodationFavorite({item,labelSuffix=""}:{item:SavedPlace|null;labelSuffix?:string}){
 const {trip,persistTrip,storageReadError}=useTrip();
 if(!item)return null;
 const legacy=matchingLegacyAccommodation(trip.saved,item);
 const tagged=trip.saved.some(p=>p.id===item.id);
 if(legacy&&!tagged)return <button type="button" className="ww-save-button" disabled aria-pressed={true} aria-label={legacy.name+' already saved in Favorites'+labelSuffix} title="Already saved. Open Favorites and choose Use as accommodation."><FiHeart aria-hidden="true" fill="currentColor"/><span>Saved</span></button>;
 return <button type="button" className="ww-save-button" aria-pressed={tagged} aria-label={(tagged?'Unsave ':'Save ')+item.name+labelSuffix}
  disabled={storageReadError||(!tagged&&trip.saved.length>=200)}
  onClick={()=>persistTrip(current=>{
   const exists=current.saved.some(p=>p.id===item.id);
   // Recheck the latest copy, so a new legacy bookmark from another tab is
   // not duplicated and an older displayed button can't remove a new save.
   if(tagged!==exists||!tagged&&matchingLegacyAccommodation(current.saved,item))return current;
   return toggleSaved(current,item);
  })}><FiHeart aria-hidden="true" fill={tagged?'currentColor':'none'}/><span>{tagged?'Saved':'Save'}</span></button>;
}
