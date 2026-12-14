import {createPublicHandler} from '../public-api.mjs';
import {tripLocation} from '../tripLocation.mjs';
export default createPublicHandler('trip-location', {run: request => tripLocation(request.query, request.headers)});
