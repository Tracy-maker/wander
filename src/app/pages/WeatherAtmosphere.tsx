import {useEffect,useRef} from 'react';

export type SkyScene='neutral'|'clear'|'cloud'|'rain'|'storm'|'snow'|'fog'|'night';
const skies:Record<SkyScene,[string,string,string]> = {
 neutral:['#31535e','#84978f','#647c79'],clear:['#478bb3','#c5dce3','#afc8bb'],
 cloud:['#566d7e','#b8c3c2','#83999c'],rain:['#283d51','#748993','#536c75'],
 storm:['#142333','#4c5a70','#354557'],snow:['#7f95a9','#d8e3e5','#9baeb5'],
 fog:['#80949a','#d3dedb','#a4b8b5'],night:['#0b182a','#243e54','#314857'],
};
const W=920,H=340;
const rand=(n:number)=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
function ridge(ctx:CanvasRenderingContext2D,height:number,amplitude:number,seed:number,color:string){
 ctx.beginPath();ctx.moveTo(0,H);
 for(let x=0;x<=W;x+=4){
  const u=x/65,i=Math.floor(u),f=u-i,smooth=f*f*(3-2*f);
  const hill=lerp(rand(seed+i),rand(seed+i+1),smooth);
  const fine=x/23,j=Math.floor(fine),g=fine-j;
  const detail=lerp(rand(seed+901+j),rand(seed+902+j),g*g*(3-2*g));
  const y=height-amplitude*(hill*.84+.16*detail);
  ctx.lineTo(x,y);
 }
 ctx.lineTo(W,H);ctx.fillStyle=color;ctx.fill();
}
function glow(ctx:CanvasRenderingContext2D,x:number,y:number,r:number,color:string){
 const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'transparent');
 ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);
}
function bolt(ctx:CanvasRenderingContext2D,alpha:number){
 const spine=[[706,10],[698,40],[704,62],[689,95],[695,108],[674,145],[678,158],[647,188],[650,203],[622,230]];
 const line=(path:number[][],seed:number)=>{ctx.beginPath();ctx.moveTo(path[0][0],path[0][1]);for(let i=1;i<path.length;i++){const [x0,y0]=path[i-1],[x1,y1]=path[i],count=Math.max(2,Math.ceil(Math.hypot(x1-x0,y1-y0)/5));for(let j=1;j<=count;j++){const f=j/count,jitter=j===count?0:(rand(seed+i*17+j)-.5)*9;ctx.lineTo(lerp(x0,x1,f)+jitter,lerp(y0,y1,f));}}ctx.stroke();};
 ctx.save();ctx.globalAlpha=alpha;ctx.strokeStyle='#a6bbe9';ctx.lineCap='round';ctx.lineJoin='round';
 ctx.shadowColor='#b7cffb';ctx.shadowBlur=17;ctx.lineWidth=3;line(spine,45);
 ctx.shadowBlur=4;ctx.strokeStyle='#f2f8ff';ctx.lineWidth=1.15;line(spine,45);
 ctx.globalAlpha=alpha*.63;ctx.lineWidth=.65;line([[689,95],[661,103],[646,121],[633,136],[609,139],[588,154]],84);
 line([[674,145],[698,155],[709,181],[726,193]],101);line([[646,121],[639,150],[625,169]],119);
 line([[647,188],[627,187],[608,196],[588,219]],134);ctx.restore();
}
function draw(ctx:CanvasRenderingContext2D,sky:SkyScene,elapsed:number,still:boolean){
 const [top,horizon,far]=skies[sky],t=elapsed/1000;
 const grad=ctx.createLinearGradient(0,0,0,H);grad.addColorStop(0,top);grad.addColorStop(.72,horizon);grad.addColorStop(1,far);
 ctx.fillStyle=grad;ctx.fillRect(0,0,W,H);
 const sun=sky==='clear';
 if(sun){glow(ctx,706,66,280,'rgba(255,224,156,.67)');glow(ctx,706,66,47,'rgba(255,247,216,.95)');}
 if(sky==='night'){
  for(let i=0;i<80;i++){const alpha=.18+rand(i+92)*.53;ctx.fillStyle=`rgba(225,240,255,${alpha})`;ctx.fillRect(rand(i+191)*W,rand(i+227)*190,.7+rand(i)*1.5,.7+rand(i)*1.5);}
  glow(ctx,738,59,85,'rgba(211,228,240,.2)');ctx.fillStyle='#c9dbe5';ctx.beginPath();ctx.arc(738,59,17,0,Math.PI*2);ctx.fill();
 }
 const clouds=sky==='storm'||sky==='rain'||sky==='cloud'||sky==='fog'||sky==='snow'||sky==='neutral';
 if(clouds||sun){
  const dark=sky==='storm'||sky==='rain';
  for(let i=0;i<30;i++){
   const drift=still?0:t*(2+rand(i+62)*3),x=((rand(i+4)*1140+drift)%1140)-110;
   const y=20+rand(i+71)*(dark?132:96);
   const radius=65+rand(i+133)*130;
   glow(ctx,x,y,radius,dark?`rgba(18,30,47,${.09+rand(i+61)*.15})`:`rgba(225,233,235,${sun?.05:.1+rand(i+61)*.08})`);
  }
 }
 if(sky==='storm'){
  // At most one slow, localized illumination per 10 seconds; never a full-screen flash.
  const phase=still?.5:(t+1.2)%10;
  if(phase<1.35){
   const strength=still?.48:Math.sin(Math.PI*phase/1.35)*.75;
   glow(ctx,705,65,105,`rgba(182,197,238,${strength*.19})`);bolt(ctx,strength);
  }
 }
 const palettes=sky==='night'?['#253e50','#1c3747','#182f3d']:sky==='storm'?['#536475','#354c5a','#203844']:sky==='snow'?['#bcc9cc','#8fa6b0','#627d89']:['#91a9a8','#648689','#395f64'];
 ridge(ctx,245,102,251,palettes[0]);ridge(ctx,282,82,419,palettes[1]);ridge(ctx,316,60,157,palettes[2]);
 if(sky==='fog'){for(let i=0;i<10;i++)glow(ctx,((rand(i+45)*1150+(still?0:t*4))%1150)-105,190+rand(i+75)*100,140,'rgba(225,235,232,.17)');}
 if(sky==='rain'||sky==='storm'||sky==='snow'){
  const snow=sky==='snow';
  ctx.lineCap='round';
  for(let i=0;i<(snow?100:130);i++){
   const v=(snow?15:155)+rand(i+60)*(snow?35:200);
   const y=(rand(i+41)*H+(still?0:t*v))%H;
   const x=(rand(i+232)*W+(still?0:t*(snow?7:-39))+W*100)%W;
   const alpha=.10+rand(i+99)*.28;
   if(snow){ctx.fillStyle=`rgba(242,249,250,${alpha+.16})`;ctx.beginPath();ctx.arc(x,y,.65+rand(i+17)*1.75,0,Math.PI*2);ctx.fill();}
   else{ctx.strokeStyle=`rgba(205,224,234,${alpha})`;ctx.lineWidth=.65;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-4,y+7+rand(i+52)*14);ctx.stroke();}
  }
 }
}
export default function WeatherAtmosphere({sky}:{sky:SkyScene}){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const canvas=ref.current,ctx=canvas?.getContext('2d');if(!canvas||!ctx)return;
  const pref=matchMedia('(prefers-reduced-motion: reduce)');let id:number|null=null,last=0,start=0,visible=true;
  const stop=()=>{if(id!==null)cancelAnimationFrame(id);id=null;};
  const render=(now:number)=>{id=null;if(!visible||document.hidden||pref.matches)return;if(!start)start=now;if(!last||now-last>=50){draw(ctx,sky,now-start,false);last=now;}id=requestAnimationFrame(render);};
  const refresh=()=>{stop();start=0;last=0;draw(ctx,sky,0,true);if(visible&&!document.hidden&&!pref.matches)id=requestAnimationFrame(render);};
  const observer=new IntersectionObserver(entries=>{visible=entries.some(entry=>entry.isIntersecting);if(visible)refresh();else stop();});
  observer.observe(canvas);pref.addEventListener('change',refresh);document.addEventListener('visibilitychange',refresh);refresh();
  return()=>{stop();observer.disconnect();pref.removeEventListener('change',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[sky]);
 return <canvas ref={ref} width={W} height={H} data-weather-scene={sky} aria-hidden="true" style={{display:'block',width:'100%',height:'100%',objectFit:'cover'}}/>;
}
