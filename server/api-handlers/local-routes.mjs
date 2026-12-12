// Node and hosted bundles share the exact same handlers.
import health from './health.mts';
import cityGuide from './city-guide.mts';
import discover from './discover.mts';
import events from './events.mts';
import tripLocation from './trip-location.mts';

export const localRoutes = new Map([
  ['/api/health', health], ['/api/city-guide', cityGuide], ['/api/discover', discover],
  ['/api/events', events], ['/api/trip-location', tripLocation],
]);
