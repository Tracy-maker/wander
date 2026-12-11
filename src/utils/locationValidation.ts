// A successful provider lookup is still needed to establish that a place exists.
export function locationInputError(value: unknown,{coordinates=false}={}){
 const q=String(value??'').trim();
 if(!q)return 'Enter a city or location.';
 if(q.length>100)return 'Enter a location with 100 characters or fewer.';
 if(coordinates&&/^[+-]?\d+(?:\.\d+)?\s*,\s*[+-]?\d+(?:\.\d+)?$/.test(q)){
  const [lat,lng]=q.split(',').map(Number);
  return Math.abs(lat)<=90&&Math.abs(lng)<=180?'':'Enter valid coordinates: latitude -90 to 90, longitude -180 to 180.';
 }
 if(!/\p{L}/u.test(q)||/[<>@#{}[\]\\|=]/u.test(q)||/\p{Cc}/u.test(q)||/https?:\/\//i.test(q))return 'Enter a valid city or address, not just numbers, symbols or a website.';
 return '';
}
