// Isolate browser tests from Firebase free transfer quota. Live content is verified
// separately against the published SHA-256 manifest, not simulated as provider data.
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jcfkAAAAASUVORK5CYII=','base64');
exports.firebaseVisual=route=>{
 const url=new URL(route.request().url());
 const earthRewrite=['localhost','127.0.0.1'].includes(url.hostname)&&/^\/earth-textures\/v1\/earth\/(day|night)\.webp$/.test(url.pathname);
 if(!earthRewrite&&(url.origin!=='https://wanderwhiz-assets.web.app'||!url.pathname.startsWith('/v1/visuals/')))return false;
 return route.fulfill({status:200,contentType:'image/png',body:png});
};
