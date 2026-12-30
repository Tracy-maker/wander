'use strict';
// Keep the live-data regression deterministically inside NYC's current review
// window, independently of the French fixture. The adapter still has to route
// and map the official row, render it, and write the exact event to My Itinerary.
const {events,checkedOn,expiresOn}=require('../../server/events/data/nyc-parks-events.json');
const scoped=events.filter(row=>row.date>=checkedOn&&row.date<=expiresOn);
const witness=scoped.find(row=>row.title==='44th Annual Wreath Interpretations at the Arsenal Gallery')
 ??scoped.find(row=>!scoped.some(other=>other.date===row.date&&other.title===row.title&&other.id!==row.id));
if(!witness)throw Error('NYC snapshot lacks an unambiguous reviewed exact-day test listing.');
module.exports={event:witness.title,date:witness.date,clock:witness.date+'T14:00:00Z',venue:witness.venue,url:witness.url};
