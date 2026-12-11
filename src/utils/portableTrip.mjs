import {validateItinerary, validDate} from './pipItinerary.mjs';

// A portable trip is an allowlisted snapshot, not a backup of browser storage.
// In particular, validateItinerary normally retains Pip conversation history.
export function toPortableTrip(input) {
 if (!input || typeof input.id !== 'string' || !/^[A-Za-z0-9:_-]{1,160}$/.test(input.id) || input.id === 'preview' ||
     typeof input.createdAt !== 'string' || !Number.isFinite(Date.parse(input.createdAt)) || !validDate(input.startDate)) {
  throw new Error('This trip could not be transferred.');
 }
 const data = validateItinerary({
  destination: input.destination,
  name: input.name,
  source: input.source,
  startDate: input.startDate,
  accommodation: input.accommodation,
  transport: input.transport,
  currency: input.currency,
  budget: input.budget,
  days: input.days,
 }, {allowConfirmedPlaces: true});
 delete data.conversation;
 return {id: input.id, createdAt: new Date(input.createdAt).toISOString(), ...data};
}
