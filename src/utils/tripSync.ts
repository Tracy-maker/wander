import {copyItineraryToDevice,inspectTripCopy} from './pipItinerary.mjs';
export {inspectTripCopy};
import type {PortableItinerary, SavedItinerary} from './pipItinerary.mjs';
import {toPortableTrip} from './portableTrip.mjs';

export const SYNC_LIMIT = 3;
export interface CloudTrips {
 revision: number;
 trips: PortableItinerary[];
}

export function readCloudTrips(data: unknown): CloudTrips {
 if (!data) return {revision: 0, trips: []};
 const {schema, revision, trips: incoming} = data as {schema?: unknown; revision?: number; trips?: unknown};
 if (schema !== 1 || !Number.isSafeInteger(revision) || revision! < 1 ||
     !Array.isArray(incoming) || incoming.length > SYNC_LIMIT) throw Error('Unreadable trip backup');
 const trips = incoming.map(toPortableTrip);
 if (new Set(trips.map(t => t.id)).size !== trips.length) throw Error('Duplicate trips');
 return {revision: revision!, trips};
}

export function saveTripToDevice(storage: Pick<Storage, 'getItem' | 'setItem'>, cloudTrip: PortableItinerary,expected?:{localCopy:string|null}): void {
 copyItineraryToDevice(storage, toPortableTrip(cloudTrip),undefined,expected);
}

export function setCloudTrip(current: CloudTrips, trip: SavedItinerary): PortableItinerary[] {
 const safe = toPortableTrip(trip);
 const index = current.trips.findIndex(t => t.id === safe.id);
 if (index < 0 && current.trips.length >= SYNC_LIMIT) throw Error('Your account already has three synced trips. Remove a cloud copy before adding another.');
 return index < 0 ? [safe, ...current.trips] : current.trips.map(t => t.id === safe.id ? safe : t);
}
