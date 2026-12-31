import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Canvas,useFrame,useThree,type ThreeEvent} from '@react-three/fiber';
import {Html,OrbitControls} from '@react-three/drei';
import {BackSide,Color,LinearFilter,Quaternion,SRGBColorSpace,TextureLoader,Vector3,type Mesh,type Texture} from 'three';
import type {OrbitControls as OrbitControlsImpl} from 'three-stdlib';
import type {SolarPosition} from '../../../utils/worldTime';
import {globePosition,solarVector,nearestGlobeCity} from './globeGeometry';

export type GlobeCity={key:string;name:string;lat:number;lng:number;label:string;selected:boolean;zone:string;time:string;date:string;offset:string;light:string;priority:boolean;overview:boolean};
export type GlobeFailure='webgl'|'renderer'|'texture'|'context'|'timeout';
export type GlobeProps={cities:GlobeCity[];focus:{lat:number;lng:number}|null;sun:SolarPosition;onSelect:(key:string)=>void;onFailure:(reason:GlobeFailure)=>void;onReady:()=>void;onRestoreFocus:()=>void;active:boolean;reducedMotion:boolean;textureRevision:number};

const vertexShader=`
 varying vec2 vUv;
 varying vec3 vNormal;
 varying vec3 vView;
 void main(){
   vUv=uv; vNormal=normalize(normal);
   vView=normalize(- (modelViewMatrix * vec4(position,1.)).xyz);
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`;
const fragmentShader=`
 uniform sampler2D dayMap;
 uniform sampler2D nightMap;
 uniform vec3 sun;
 varying vec2 vUv;
 varying vec3 vNormal;
 void main(){
   float incidence=dot(normalize(vNormal),sun);
   float diffuse=0.72+0.28*max(incidence,0.);
   float daylight=smoothstep(-0.12,0.06,incidence);
   vec3 day=texture2D(dayMap,vUv).rgb*diffuse+vec3(.003,.006,.008);
   vec3 nightBase=texture2D(dayMap,vUv).rgb*vec3(0.20,0.29,0.32)*0.36;
   vec3 night=nightBase+texture2D(nightMap,vUv).rgb*0.84+vec3(.006,.014,.019);
   vec3 result=mix(night,day,daylight);
   result+=vec3(0.08,0.045,0.012)*exp(-pow(incidence/0.045,2.))*0.28;
   gl_FragColor=vec4(result,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`;
const atmosphereVertex=`
 varying vec3 vNormal;
 varying vec3 vView;
 void main(){
  vNormal=normalize(normalMatrix*normal);
  vView=normalize(-(modelViewMatrix*vec4(position,1.)).xyz);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`;
const atmosphereFragment=`
 varying vec3 vNormal;
 varying vec3 vView;
 uniform vec3 tint;
 void main(){float rim=pow(1.-abs(dot(normalize(vNormal),normalize(vView))),3.);
 gl_FragColor=vec4(tint,rim*.16);}
`;

type EarthTextures=[Texture,Texture];
// Textures belong to this mounted globe, not the global useLoader cache.
// Browser HTTP caching remains in effect across visits, but GPU ownership
// ends on unmount; late image callbacks cannot revive a departed scene.
function useEarthTextures(onFailure:(reason:GlobeFailure)=>void,revision:number){
 const [textures,setTextures]=useState<EarthTextures|null>(null);
 useEffect(()=>{
  let cancelled=false,loaded=0;
  const owned:Texture[]=[];
  const memory=(navigator as Navigator&{deviceMemory?:number}).deviceMemory;
  const small=(memory!==undefined&&memory<=4)||(matchMedia('(pointer:coarse)').matches&&matchMedia('(max-width:600px)').matches);
  const loader=new TextureLoader().setCrossOrigin('anonymous');
  const complete=(texture:Texture)=>{
   if(cancelled){texture.dispose();return;}
   if(small&&texture.image?.width>960){
    const canvas=document.createElement('canvas');canvas.width=960;canvas.height=480;
    const ctx=canvas.getContext('2d');
    if(ctx){ctx.imageSmoothingQuality='high';ctx.drawImage(texture.image,0,0,960,480);texture.image=canvas;texture.needsUpdate=true;}
   }
   if(++loaded===2)setTextures(owned as EarthTextures);
  };
  for(const filename of ['day.webp','night.webp']){
   const texture=loader.load('/earth-textures/v1/earth/'+filename+(revision?'?retry='+revision:''),complete,undefined,()=>{if(!cancelled)onFailure('texture');});
   texture.colorSpace=SRGBColorSpace;texture.minFilter=LinearFilter;texture.generateMipmaps=false;
   owned.push(texture);
  }
  return()=>{cancelled=true;for(const texture of owned)texture.dispose();};
 },[onFailure,revision]);
 return textures;
}

function Planet({sun,onPoint,earthRef,textures}:Pick<GlobeProps,'sun'>&{onPoint:(point:[number,number,number])=>void;earthRef:React.RefObject<Mesh>;textures:EarthTextures}){
 const [day,night]=textures;
 const {invalidate}=useThree();
 const sunlight=useMemo(()=>new Vector3(...solarVector(sun)),[sun]);
 const uniforms=useMemo(()=>({dayMap:{value:day},nightMap:{value:night},sun:{value:new Vector3()}}),[day,night]);
 const atmosphere=useMemo(()=>({tint:{value:new Color('#a4cfcc')}}),[]);
 useEffect(()=>{uniforms.sun.value.copy(sunlight);invalidate();},[uniforms,sunlight,invalidate]);
 // R3F disposes these declarative sphere geometries and shader materials
 // when the Canvas unmounts. Textures have separate ownership above.
 return <><mesh ref={earthRef} onClick={(event:ThreeEvent<MouseEvent>)=>{if(event.delta<5){event.stopPropagation();onPoint(event.point.toArray());}}}>
   <sphereGeometry args={[1,64,48]}/>
   <shaderMaterial uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader}/>
 </mesh><mesh scale={1.018}>
   <sphereGeometry args={[1,48,32]}/>
   <shaderMaterial uniforms={atmosphere} vertexShader={atmosphereVertex} fragmentShader={atmosphereFragment} transparent depthWrite={false} side={BackSide}/>
 </mesh></>;
}

function Scene({cities,focus,sun,onSelect,onFailure,onReady,onInspect,inspecting,textures,active,reducedMotion,onDprChange}:GlobeProps&{onInspect:(key:string|null,km?:number,trigger?:HTMLButtonElement)=>void;inspecting:boolean;textures:EarthTextures;onDprChange:(dpr:number)=>void}){
 const orbit=useRef<OrbitControlsImpl|null>(null);
 const earthRef=useRef<Mesh>(null);
 const moving=useRef(false),resumeAt=useRef(0),visibleRef=useRef(true),focusHold=useRef(false),hovering=useRef(false);
 const slow=useRef({samples:0,elapsed:0,lastActive:false});
 const wakeTimer=useRef<number|undefined>();
 const desired=useRef<Vector3|null>(null);
 const {camera,gl,setDpr,invalidate}=useThree();
 const wakeAfter=(ms:number)=>{window.clearTimeout(wakeTimer.current);resumeAt.current=performance.now()+ms;wakeTimer.current=window.setTimeout(()=>{if(visibleRef.current)invalidate();},ms);};
 const [ready,setReady]=useState(false);
 const [visibleExtra,setVisibleExtra]=useState<string[]>([]);
 const pins=useMemo(()=>{const ordered=[...cities].sort((a,b)=>Number(b.selected)-Number(a.selected)||Number(b.priority)-Number(a.priority));return ordered.filter((city,i)=>!ordered.slice(0,i).some(other=>other.zone===city.zone&&other.name.split(',')[0].trim().toLowerCase()===city.name.split(',')[0].trim().toLowerCase()&&Math.hypot(other.lat-city.lat,other.lng-city.lng)<.12));},[cities]);
 const densityAt=useRef(0);
 const targetLat=focus?.lat,targetLng=focus?.lng;
 useEffect(()=>{
   const vector=new Vector3(...globePosition(targetLat??15,targetLng??0));
   if(!ready){focusHold.current=!!focus;camera.position.copy(vector.multiplyScalar(2.9));camera.lookAt(0,0,0);orbit.current?.update();setReady(true);onReady();}
   else {focusHold.current=true;desired.current=vector;resumeAt.current=performance.now()+4000;}
   invalidate();
 },[targetLat,targetLng]); // Only a city change moves the user's camera.
 useEffect(()=>{
   const lost=(e:Event)=>{e.preventDefault();onFailure('context');};
   gl.domElement.addEventListener('webglcontextlost',lost);
   return()=>{window.clearTimeout(wakeTimer.current);gl.domElement.removeEventListener('webglcontextlost',lost);};
 },[gl,onFailure]);
 useEffect(()=>{
   visibleRef.current=active;
   if(active)invalidate();
   else {if(orbit.current)orbit.current.autoRotate=false;window.clearTimeout(wakeTimer.current);slow.current.lastActive=false;}
 },[active,invalidate]);
 useEffect(()=>{invalidate();},[inspecting,invalidate]);
 useFrame((_state,delta)=>{
   const controls=orbit.current;
   if(!controls||!visibleRef.current)return;
   if(desired.current&&!moving.current){
     const current=camera.position.clone().normalize();
     const q=new Quaternion().setFromUnitVectors(current,desired.current);
     const step=reducedMotion?q:new Quaternion().slerp(q,1-Math.exp(-Math.min(delta,.05)*5));
     const next=current.applyQuaternion(step);
     const distance=camera.position.length();
     camera.position.copy(next.multiplyScalar(distance));controls.update();
     if(current.angleTo(desired.current)<.008)desired.current=null;
   }
   controls.autoRotate=visibleRef.current&&!reducedMotion&&!inspecting&&!focusHold.current&&!hovering.current&&!desired.current&&!moving.current&&performance.now()>resumeAt.current;
   const time=performance.now();
   if(time-densityAt.current>180){
     densityAt.current=time;
     const distance=camera.position.length(),near=distance<2.82;
     const separation=.055+Math.max(0,distance-2.15)*.105;
     const front=camera.position.clone().normalize();
     const occupied=pins.filter(c=>c.priority||c.selected||c.overview).map(c=>new Vector3(...globePosition(c.lat,c.lng)));
     const more=near?pins.filter(c=>!c.priority&&!c.selected&&!c.overview).map(c=>({key:c.key,position:new Vector3(...globePosition(c.lat,c.lng))})).filter(c=>front.dot(c.position)>.55).sort((a,b)=>front.dot(b.position)-front.dot(a.position)):[];
     const keys:string[]=[];
     for(const c of more){
      if(occupied.some(v=>v.angleTo(c.position)<separation))continue;
      occupied.push(c.position);keys.push(c.key);
      if(keys.length>=12)break;
     }
     setVisibleExtra(prev=>prev.join('|')===keys.join('|')?prev:keys);
   }
   // Reduce rendering cost on sustained slow frames. Fall back only on a
   // real context/renderer/texture failure, not a device or FPS heuristic.
   const s=slow.current;
   const motionActive=controls.autoRotate||!!desired.current||moving.current;
   // A paused frame does not count as a slow GPU frame. OrbitControls
   // invalidates its own damping changes; automatic motion is requested here.
   if(motionActive)invalidate();
   if(motionActive&&s.lastActive&&delta>0){
     s.samples++;s.elapsed+=Math.min(delta,.2);
     if(s.samples===90){
       if(s.elapsed/s.samples>1/24){
         // Slow but functioning WebGL remains interactive; progressively lower
         // pixel density before the user ever needs the voluntary 2D option.
         const ratio=gl.getPixelRatio();
         const next=ratio>1?1:ratio>.8?.8:ratio>.65?.65:ratio;
         if(next<ratio){setDpr(next);onDprChange(next);}
       }
       s.samples=0;s.elapsed=0;
     }
   }
   if(!motionActive){s.samples=0;s.elapsed=0;}
   s.lastActive=motionActive;
 });
 return <>
   <Planet sun={sun} textures={textures} earthRef={earthRef} onPoint={point=>{const hit=nearestGlobeCity(point,cities);if(hit){focusHold.current=true;desired.current=new Vector3(...globePosition(hit.city.lat,hit.city.lng));resumeAt.current=performance.now()+4000;invalidate();onInspect(hit.city.key,hit.km);onSelect(hit.city.key);}else onInspect(null);}}/>
   {pins.filter(city=>city.priority||city.selected||city.overview||visibleExtra.includes(city.key)).map(city=><Html key={city.key} position={globePosition(city.lat,city.lng,1.004)} center occlude={[earthRef]} zIndexRange={[2,0]}>
     <button type="button" className="ww-globe-pin" style={{display:'grid',placeItems:'center',width:30,height:30}} aria-label={city.label} aria-pressed={city.selected}
       onPointerEnter={()=>{hovering.current=true;invalidate();}} onPointerLeave={()=>{hovering.current=false;wakeAfter(1500);}} onFocus={()=>{hovering.current=true;invalidate();}} onBlur={()=>{hovering.current=false;wakeAfter(1500);}}
       onClick={event=>{focusHold.current=true;desired.current=new Vector3(...globePosition(city.lat,city.lng));resumeAt.current=performance.now()+4000;invalidate();onInspect(city.key,undefined,event.currentTarget);onSelect(city.key);}}
       title={city.name}><span aria-hidden="true" style={{width:7,height:7,borderRadius:'50%',background:'#fff3dc',outline:city.selected?'2px solid #ffcf9a':undefined}}/></button>
   </Html>)}
   <OrbitControls ref={orbit} enablePan={false} enableDamping={!reducedMotion} dampingFactor={.09} minDistance={2.15} maxDistance={5}
     autoRotateSpeed={.26} rotateSpeed={.6} zoomSpeed={.6}
     onStart={()=>{moving.current=true;focusHold.current=false;hovering.current=false;desired.current=null;if(orbit.current)orbit.current.autoRotate=false;invalidate();}}
     onEnd={()=>{moving.current=false;wakeAfter(3500);}}/>
 </>;
}
function WorldGlobe(props:GlobeProps){
 const textures=useEarthTextures(props.onFailure,props.textureRevision);
 const [dpr,setDpr]=useState<number|[number,number]>(()=>{
  const memory=(navigator as Navigator&{deviceMemory?:number}).deviceMemory;
  if(memory!==undefined&&memory<=2)return .8;
  return (memory!==undefined&&memory<=4)||(matchMedia('(pointer:coarse)').matches&&matchMedia('(max-width:600px)').matches)?[1,1.25]:[1,1.5];
 });
 const [inspection,setInspection]=useState<{key:string|null;km?:number}|null>(null);
 const inspectionTrigger=useRef<HTMLButtonElement|null>(null);
 const city=inspection?.key?props.cities.find(c=>c.key===inspection.key):null;
 const selected=props.cities.find(c=>c.selected)?.key;
 useEffect(()=>{setInspection(current=>current?.key&&current.key!==selected?null:current);},[selected]);
 const closeInspection=()=>{
  const trigger=inspectionTrigger.current;
  inspectionTrigger.current=null;
  setInspection(null);
  // The marker may be occluded or gone following a globe rotation. A direct
  // canvas inspection has no focusable trigger, so use the persistent control.
  if(trigger?.isConnected&&trigger.getClientRects().length&&getComputedStyle(trigger).visibility==='visible'){
   trigger.focus({preventScroll:true});
   if(document.activeElement===trigger)return;
  }
  props.onRestoreFocus();
 };
 const card:React.CSSProperties={position:'absolute',top:'.6rem',left:'.6rem',maxWidth:'min(145px,44%)',borderRadius:'.7rem',padding:'.45rem .6rem',backgroundColor:'var(--clock-panel)',background:'color-mix(in srgb,var(--clock-panel),var(--ww-ink) 9%)',color:'var(--ww-ink)',border:'1px solid var(--ww-line)',boxShadow:'0 2px 12px #23444118',transition:props.reducedMotion?'none':'background-color .35s,color .35s',fontSize:'.72rem',lineHeight:1.4,zIndex:4};
 if(!textures)return null;
 return <><Canvas frameloop={props.active?'demand':'never'} camera={{position:[2.9,0,0],fov:43,near:.1,far:20}} dpr={dpr}
  gl={{alpha:true,antialias:true,powerPreference:'low-power'}} aria-label="Interactive three-dimensional Earth">
  <Scene {...props} textures={textures} onDprChange={setDpr} inspecting={inspection!==null} onInspect={(key,km,trigger)=>{inspectionTrigger.current=trigger??null;setInspection({key,km});}}/>
 </Canvas>{inspection&&<aside style={card} aria-label="Globe city details"><button type="button" onClick={closeInspection} aria-label="Close city details" style={{float:'right',width:44,height:44,display:'inline-grid',placeItems:'center',padding:0}}>×</button>{city?<><strong>{city.name}</strong><div style={{fontSize:'1.15rem',fontWeight:700,fontVariantNumeric:'tabular-nums'}}>{city.time.slice(0,5)}</div><div>{city.date} · {city.offset}</div><div>{city.zone.replaceAll('_',' ')}</div><div>{city.light}{inspection.km!==undefined&&' · ' + Math.round(inspection.km) + ' km nearby'}</div></>:<span>No known city within 350 km. Try another location or search for a city.</span>}</aside>}</>;
}

export default React.memo(WorldGlobe);
