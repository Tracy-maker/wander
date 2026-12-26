import {validateEditableItinerary, validDate} from './pipItinerary.mjs';
import type {PortableItinerary} from './pipItinerary.mjs';

// A portable trip is an allowlisted snapshot, not a backup of browser storage.
export function toPortableTrip(input: unknown): PortableItinerary {
 const value = input as Partial<Record<keyof PortableItinerary, unknown>> | null | undefined;
 if (!value || typeof value.id !== 'string' || !/^[A-Za-z0-9:_-]{1,160}$/.test(value.id) || value.id === 'preview' ||
     typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt)) || !validDate(value.startDate)) {
  throw new Error('This trip could not be transferred.');
 }
 const {conversation: _privateConversation, ...data} = validateEditableItinerary({
  destination: value.destination,
  destinationCity: value.destinationCity,
  departureCity: value.departureCity,
  departureLocation: value.departureLocation,
  name: value.name,
  source: value.source,
  startDate: value.startDate,
  accommodation: value.accommodation,
  transport: value.transport,
  currency: value.currency,
  budget: value.budget,
  budgetIntent: value.budgetIntent,
  budgetAllocation: value.budgetAllocation,
  budgetScope: value.budgetScope,
  planningPreferences: value.planningPreferences,
  travelerCount: value.travelerCount,
  arrival: value.arrival,
  days: value.days,
  whatIfDeferred: value.whatIfDeferred,
 });
 return {id: value.id, createdAt: new Date(value.createdAt).toISOString(), ...data};
}
