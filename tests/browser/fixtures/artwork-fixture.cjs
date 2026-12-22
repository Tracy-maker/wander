// Browser tests never call Firebase for the approved photographic fixtures.
const fs=require('node:fs');
const path=require('node:path');
const manifest=require('../../../docs/FIREBASE_PUBLIC_ASSETS_SHA256.json');
const {createHash}=require('node:crypto');
const root=path.join(process.cwd(),'.artwork-test-fixtures');
const cloudOnly=[
 'guide/user-guide/trip.webp',
 'guide/home-photo/adapt.webp',
 'guide/home-photo/discover.webp',
 'guide/home-photo/journey.webp',
 'guide/home-photo/plan.webp',
 'guide/user-guide/weather.webp',
 'guide/user-guide/explore.webp',
 'guide/user-guide/agenda.webp',
 'guide/user-guide/currency.webp',
 'guide/user-guide/rain.webp',
 'guide/user-guide/sleep.webp',
 'guide/user-guide/walk.webp',
 'guide/user-guide/spend.webp',
 'guide/user-guide/time.webp',
 'guide/user-guide/skip.webp',
 'guide/my-trip-companions.webp',
];
function fixturePath(local) {
 if(!cloudOnly.includes(local))return null;
 const file=path.join(root,local),expected=manifest[local==='guide/user-guide/trip.webp'?'/v1/guide/user-guide/trip-8cf375fa.webp':'/v1/'+local];
 const data=fs.readFileSync(file);
 if(data.length!==expected.bytes||createHash('sha256').update(data).digest('hex')!==expected.sha256)throw Error('Run prepare-artwork-fixtures: '+local);
 return file;
}
async function installArtworkFixture(page){
 await page.route('**/guide/**/*.webp',route=>{
  const pathname=new URL(route.request().url()).pathname.replace(/^\/v1\//,'').replace(/^\//,'');
  const file=fixturePath(pathname);return file?route.fulfill({path:file,contentType:'image/webp'}):route.fallback();
 });
}
module.exports={installArtworkFixture,fixturePath};
