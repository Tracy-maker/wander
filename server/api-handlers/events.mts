import {createPublicHandler} from '../public-api.mjs';
import {discoverEvents} from '../events/index.mts';
export default createPublicHandler('events', {run: request => discoverEvents(request.query ?? {})});
