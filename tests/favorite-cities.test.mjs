import {test} from 'node:test';
import assert from 'node:assert/strict';
import {favoriteCityFromSearch,groupFavoriteCities,groupFavoriteCountries} from '../src/utils/favoriteCities.mjs';
import {emptyTrip,eventItem,placeItem,sanitizeTrip,toggleSaved} from '../src/utils/tripPlan.mjs';

test('saved cities are optional, global, and unrelated to visitor coordinates',()=>{
 const museum={id:'one',name:'Museum',longitude:-75.7,latitude:45.42};
 const explicit=favoriteCityFromSearch('Ottawa, Ontario, Canada',{lat:45.42,lng:-75.7},museum);
 assert.deepEqual(explicit,{name:'Ottawa',country:'CA'});
 assert.equal(favoriteCityFromSearch('Current location',{lat:45.42,lng:-75.7},museum),undefined);
 assert.equal(favoriteCityFromSearch('Ottawa, Canada',{lat:45.42,lng:-75.7},{latitude:52,longitude:18}),undefined);
 assert.equal(favoriteCityFromSearch('45.42, -75.7',{lat:45.42,lng:-75.7},museum),undefined);
 const saved=placeItem(museum,'attraction',explicit);
 const plan=sanitizeTrip(toggleSaved(emptyTrip(),saved));
 assert.deepEqual(plan.saved[0].city,explicit);
 assert.equal(toggleSaved(plan,saved).saved.length,0);
 const event=eventItem({id:'festival',title:'Festival'}, {name:'Accra, Ghana',country:'GH'});
 assert.deepEqual(event.city,{name:'Accra',country:'GH'});
});
test('favorites group by known city, disambiguate only matching names, and retain unknown records',()=>{
 const raw=sanitizeTrip({saved:[
  {kind:'attraction',id:'museum',name:'Gallery',latitude:45.426,longitude:-75.69},
  {kind:'food',id:'cafe',name:'Cafe',address:'30 Elgin Street, Ottawa, Canada'},
  {kind:'food',id:'other-cafe',name:'Other cafe',city:{name:'Ottawa',country:'US'}},
  {kind:'event',id:'event',name:'Performance',address:'Venue · Accra, Ghana'},
  {kind:'food',id:'legacy',name:'Unknown legacy',latitude:7,longitude:44},
 ]}).saved;
 const groups=groupFavoriteCities(raw);
 assert.deepEqual(groups.map(g=>g.label),['Accra','Ottawa · Canada','Ottawa · United States','Other cities']);
 assert.deepEqual(groups.find(g=>g.label==='Ottawa · Canada').places.map(p=>p.id),['museum','cafe']);
 assert.equal(groups.at(-1).places[0].id,'legacy');
 assert.deepEqual(groupFavoriteCountries(groups).map(g=>g.label),['Canada','Ghana','United States','Other locations']);
 assert.equal(raw[0].city,undefined,'a retroactive guess is not written into older records');
});
