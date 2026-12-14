import {createPublicHandler} from '../public-api.mjs';
import {discoverPlaces} from '../discovery.mjs';
export default createPublicHandler('discover', {run: request => discoverPlaces(request.query ?? {})});
