export type PipPoint = {x: number; y: number};
export type FrameSize = {width: number; height: number};
export interface PipPreferences {dock: 'float'; size: number; launcher: PipPoint | null; panel: PipPoint | null}
export const DOCKS=['left','right','top','bottom','float'];
export function clampPosition(p: PipPoint | null | undefined,viewport: FrameSize,box: FrameSize,margin=8){
 const maxX=Math.max(margin,viewport.width-box.width-margin),maxY=Math.max(margin,viewport.height-box.height-margin);
 return {x:Math.max(margin,Math.min(maxX,Number.isFinite(p?.x)?p!.x:maxX)),y:Math.max(margin,Math.min(maxY,Number.isFinite(p?.y)?p!.y:maxY))};
}
export function readPipPreferences(storage: Pick<Storage,'getItem'>): PipPreferences{
 try{
 const saved=JSON.parse(storage.getItem('wanderwhiz.pip.v2')||'{}')||{};
 const dock='float';
 const size=Number(saved.size||storage.getItem('pip-size')||32);
 const point=(p: PipPoint | null | undefined)=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)?{x:p!.x,y:p!.y}:null;
 return {dock,size:Number.isFinite(size)?Math.max(26,Math.min(45,size)):32,launcher:point(saved.launcher),panel:point(saved.panel)};
 }catch{return {dock:'float',size:32,launcher:null,panel:null};}
}
