export const accommodationTypes = [
  ['hotel', 'Hotel'], ['hostel', 'Hostel'], ['motel', 'Motel'],
  ['guest_house', 'Guest house'], ['apartment', 'Holiday apartment'],
  ['chalet', 'Holiday cottage'], ['resort', 'Resort'],
  ['camp_site', 'Campsite'], ['caravan_site', 'Caravan park'],
] as const;

export function accommodationTypeLabel(kind?: string) {
  return accommodationTypes.find(([id]) => id === kind)?.[1] ?? 'Type not listed';
}
