import {itinerariesChanged, itineraryKey, readItineraries} from './pipItinerary.mjs';
import {toPortableTrip} from './portableTrip.mjs';

export const SYNC_LIMIT = 3;

export function readCloudTrips(data) {
 if (!data) return {revision: 0, trips: []};
 if (data.schema !== 1 || !Number.isSafeInteger(data.revision) || data.revision < 1 ||
     !Array.isArray(data.trips) || data.trips.length > SYNC_LIMIT) throw Error('Unreadable trip backup');
 const trips = data.trips.map(toPortableTrip);
 if (new Set(trips.map(t => t.id)).size !== trips.length) throw Error('Duplicate trips');
 return {revision: data.revision, trips};
}

export function saveTripToDevice(storage, cloudTrip) {
 const trip = toPortableTrip(cloudTrip);
 const local = readItineraries(storage);
 const old = local.find(t => t.id === trip.id);
 if (!old && local.length >= SYNC_LIMIT) throw Error('This device already has three saved trips. Remove one before copying a trip here.');
 // Do not discard the original conversation already on this device.
 const next = {...trip, conversation: old?.conversation ?? []};
 const rows = old ? local.map(t => t.id === trip.id ? next : t) : [next, ...local];
 storage.setItem(itineraryKey, JSON.stringify(rows));
 if (typeof window !== 'undefined') window.dispatchEvent(new Event(itinerariesChanged));
}

export function setCloudTrip(current, trip) {
 const safe = toPortableTrip(trip);
 const index = current.trips.findIndex(t => t.id === safe.id);
 if (index < 0 && current.trips.length >= SYNC_LIMIT) throw Error('Your account already has three synced trips. Remove a cloud copy before adding another.');
 return index < 0 ? [safe, ...current.trips] : current.trips.map(t => t.id === safe.id ? safe : t);
}
