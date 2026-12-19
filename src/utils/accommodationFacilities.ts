// Keep these interpretations narrow; absence and unsupported values mean unknown.
// https://wiki.openstreetmap.org/wiki/Key:internet_access
// https://wiki.openstreetmap.org/wiki/Key:wheelchair
// https://wiki.openstreetmap.org/wiki/Key:shower
export const accommodationFacilityOptions = [
  ['wifi', 'Wi-Fi'],
  ['wheelchair', 'Wheelchair access'],
  ['shower', 'Showers'],
] as const;
export type AccommodationFacility = typeof accommodationFacilityOptions[number][0];
export type AccommodationFacilityEvidence = {
  source: 'OpenStreetMap',
  values: Partial<Record<AccommodationFacility, 'yes' | 'no'>>,
};
type FacilityState = 'yes' | 'no' | 'unknown';

const facilityTags = {
  wifi: ['internet_access', ['wlan']],
  wheelchair: ['wheelchair', ['yes']],
  shower: ['shower', ['yes', 'hot', 'cold']],
} as const;

export function readOsmAccommodationFacilities(tags: Partial<Record<string,string>>): AccommodationFacilityEvidence | undefined {
  const values: AccommodationFacilityEvidence['values'] = {};
  for (const [facility] of accommodationFacilityOptions) {
    const [key, affirmative]: readonly [string, readonly string[]] = facilityTags[facility];
    const value = tags[key];
    if (value === 'no') values[facility] = 'no';
    else if (value && affirmative.includes(value)) values[facility] = 'yes';
  }
  return Object.keys(values).length > 0 ? {source: 'OpenStreetMap', values} : undefined;
}

export function accommodationFacilityStatus(evidence: AccommodationFacilityEvidence | undefined, facility: AccommodationFacility, stale = false): FacilityState {
  const status = !stale && evidence?.source === 'OpenStreetMap' ? evidence.values?.[facility] : undefined;
  return status === 'yes' || status === 'no' ? status : 'unknown';
}
