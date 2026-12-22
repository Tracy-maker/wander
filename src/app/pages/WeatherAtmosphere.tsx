import {useEffect,useRef} from 'react';
import {visualAsset} from '../../utils/visualAssets';

export type SkyScene='neutral'|'clear'|'cloud'|'rain'|'storm'|'snow'|'fog'|'night';
const W=920,H=340;
const rand=(n:number)=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};
const skies:Record<SkyScene,string>={neutral:'#32545c',clear:'#467b91',cloud:'#627681',rain:'#304355',storm:'#1d2033',snow:'#8298a6',fog:'#829497',night:'#142538'};
function draw(ctx:CanvasRenderingContext2D,sky:SkyScene,elapsed:number,still:boolean){
 ctx.clearRect(0,0,W,H);
 if(sky==='fog'||sky==='cloud'){
  const phase=still?0:elapsed/1000;
  for(let i=0;i<3;i++){const x=((rand(i+80)*W+phase*8)%(W+360))-180,y=120+i*65;const g=ctx.createRadialGradient(x,y,0,x,y,250);g.addColorStop(0,sky==='fog'?'#dce7e51e':'#dae4fa0d');g.addColorStop(1,'transparent');ctx.fillStyle=g;ctx.fillRect(x-250,y-250,500,500);}
  return;
 }
 if(sky!=='rain'&&sky!=='storm'&&sky!=='snow')return;
 const snow=sky==='snow', t=elapsed/1000;
 ctx.lineCap='round';
 for(let i=0;i<(snow?70:88);i++){
  const speed=(snow?12:160)+rand(i+60)*(snow?24:180);
  const y=(rand(i+41)*H+(still?0:t*speed))%H;
  const x=(rand(i+232)*W+(still?0:t*(snow?8:-30))+W*100)%W;
  const alpha=.07+rand(i+99)*.20;
  if(snow){ctx.fillStyle=`rgba(240,248,255,${alpha+.14})`;ctx.beginPath();ctx.arc(x,y,.6+rand(i+17)*1.5,0,Math.PI*2);ctx.fill();}
  else{ctx.strokeStyle=`rgba(205,224,234,${alpha})`;ctx.lineWidth=.75;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-3,y+7+rand(i+52)*13);ctx.stroke();}
 }
}
export default function WeatherAtmosphere({sky,cityPhoto,onCityPhotoError}:{sky:SkyScene;cityPhoto?:string;onCityPhotoError?:()=>void}){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const canvas=ref.current,ctx=canvas?.getContext('2d');if(!canvas||!ctx)return;
  const pref=matchMedia('(prefers-reduced-motion: reduce)');let id:number|null=null,last=0,start=0,visible=true;
  const moving=sky==='rain'||sky==='storm'||sky==='snow'||sky==='fog'||sky==='cloud';
  const stop=()=>{if(id!==null)cancelAnimationFrame(id);id=null;};
  const render=(now:number)=>{id=null;if(!visible||document.hidden||pref.matches)return;if(!start)start=now;if(!last||now-last>=50){draw(ctx,sky,now-start,false);last=now;}id=requestAnimationFrame(render);};
  const refresh=()=>{stop();start=0;last=0;draw(ctx,sky,0,true);if(moving&&visible&&!document.hidden&&!pref.matches)id=requestAnimationFrame(render);};
  const observer=new IntersectionObserver(entries=>{visible=entries.some(entry=>entry.isIntersecting);if(visible)refresh();else stop();});
  observer.observe(canvas);pref.addEventListener('change',refresh);document.addEventListener('visibilitychange',refresh);refresh();
  return()=>{stop();observer.disconnect();pref.removeEventListener('change',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[sky]);
 return <div style={{position:'absolute',inset:0,overflow:'hidden',background:skies[sky]}} data-weather-scene={sky}>
 {sky!=='neutral'&&<img key={cityPhoto||sky} src={visualAsset(cityPhoto||'weather/'+sky+'.webp')} alt="" onError={e=>{e.currentTarget.hidden=true;if(cityPhoto)onCityPhotoError?.();}} style={{position:'absolute',right:0,top:0,width:'min(100%, max(76%, 540px))',height:'100%',objectFit:'cover',objectPosition:'center'}}/>}
 <canvas ref={ref} width={W} height={H} data-weather-scene={sky} aria-hidden="true" style={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'cover',objectPosition:'right center'}}/>
 </div>;
}
