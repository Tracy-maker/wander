import {createPublicHandler} from '../public-api.mjs';
import {discoverEvents} from '../discovery.mjs';
export default createPublicHandler('events', {run: request => discoverEvents(request.query ?? {})});
