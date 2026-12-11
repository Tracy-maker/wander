export interface ConfirmedPlace {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}
export interface ItineraryActivity {
  title: string;
  time: string;
  category: string;
  estimate: number | null;
  place?: ConfirmedPlace;
}
export interface ItineraryDraft {
  source?: 'manual';
  destination: string;
  name: string;
  startDate: string;
  accommodation: string;
  transport: string;
  currency: string;
  budget: number;
  conversation: { role: 'Pip' | 'You'; text: string }[];
  days: { day: number; items: ItineraryActivity[] }[];
}
export type PortableItinerary = Omit<ItineraryDraft, 'conversation'> & { id: string; createdAt: string };
export type SavedItinerary = ItineraryDraft & { id: string; createdAt?: unknown };
type StarterOptions = {destination: unknown; startDate: unknown; days: number; currency: string; budget: number};
export const itineraryKey: 'wander.pip.itineraries.v1';
export const itinerariesChanged: 'wander:itineraries-changed';
export function readItineraries(storage?: Pick<Storage, 'getItem'>): SavedItinerary[];
export function localDate(date?: Date): string;
export function buildStarterItinerary(options: StarterOptions): ItineraryDraft;
export function saveItinerary(storage: Pick<Storage, 'getItem' | 'setItem'>, draft: ItineraryDraft): SavedItinerary;
export function validDate(value: unknown): value is string;
export function validateItinerary(value: unknown, options?: { allowConfirmedPlaces?: boolean }): ItineraryDraft;
