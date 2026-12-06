export const DOCKS=['left','right','top','bottom','float'];
export function clampPosition(p,viewport,box,margin=8){
 const maxX=Math.max(margin,viewport.width-box.width-margin),maxY=Math.max(margin,viewport.height-box.height-margin);
 return {x:Math.max(margin,Math.min(maxX,Number.isFinite(p?.x)?p.x:maxX)),y:Math.max(margin,Math.min(maxY,Number.isFinite(p?.y)?p.y:maxY))};
}
export function readPipPreferences(storage){
 try{
 const saved=JSON.parse(storage.getItem('wanderwhiz.pip.v2')||'{}')||{};
 const dock=saved.dock||storage.getItem('pip-dock')||'right';
 const size=Number(saved.size||storage.getItem('pip-size')||32);
 const point=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)?{x:p.x,y:p.y}:null;
 return {dock:DOCKS.includes(dock)?dock:'right',size:Number.isFinite(size)?Math.max(26,Math.min(45,size)):32,launcher:point(saved.launcher),panel:point(saved.panel)};
 }catch{return {dock:'right',size:32,launcher:null,panel:null};}
}
