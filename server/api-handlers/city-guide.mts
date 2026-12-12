import {createPublicHandler} from '../public-api.mjs';
import {cityGuide} from '../cityGuide.mjs';
export default createPublicHandler('city-guide', {run: request => cityGuide(request.query ?? {})});
