import {apiVersion, versionHeaders} from '../api-contract.mjs';
import type {PublicRequest, PublicResponse} from '../public-api.mjs';

export default function health(request: PublicRequest, response: PublicResponse) {
  versionHeaders(response, 'no-store');
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({message: 'GET required.'});
  }
  // This is a liveness route, not a dependency probe. Hosted handlers may have
  // different lifetimes. Neither configuration nor provider traffic is exposed.
  return response.status(200).json({
    ok: true,
    status: 'alive',
    apiVersion,
    features: {
      manualTrip: 'client-side',
      discovery: 'not-checked',
      events: 'not-checked',
      location: 'not-checked',
      weather: 'not-checked',
      exchangeRates: 'not-checked',
      pip: 'not-checked',
      deviceSync: 'not-checked',
    },
  });
}
