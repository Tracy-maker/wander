export interface SearchLocation {lat: number; lng: number; label: string}
export function searchCities(query: string, signal?: AbortSignal): Promise<SearchLocation[]>;
