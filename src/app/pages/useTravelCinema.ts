import {useLayoutEffect,useRef} from 'react';

/** Reveal the next chapter through native scrolling; never remove focusable content. */
export function useTravelCinema(enabled=true){
 const ref=useRef<HTMLElement>(null);
 useLayoutEffect(()=>{
  const hero=ref.current,shell=hero?.parentElement;
  if(!enabled||!hero||!shell)return;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const tabs=shell.querySelector<HTMLElement>('nav[aria-label="Travel Essentials tools"]'),page=hero.closest<HTMLElement>('main'),navStyle=tabs?.getAttribute('style'),pagePad=page?.style.paddingTop??'',heroTop=hero.style.marginTop;
  let frame:number|null=null,previousEdge=-1,previousProgress=-1;
  let next:Element|null=null;
  const restore=()=>{hero.style.removeProperty('--ww-cinema-edge');hero.style.removeProperty('--ww-cinema-progress');hero.style.removeProperty('--ww-cinema-top');hero.style.marginTop=heroTop;if(page)page.style.paddingTop=pagePad;if(tabs){if(navStyle==null)tabs.removeAttribute('style');else tabs.setAttribute('style',navStyle);delete tabs.dataset.cinemaRevealed;}if(next instanceof HTMLElement){next.style.removeProperty('opacity');next.style.removeProperty('translate');}};
  const paint=()=>{
   frame=null;
   if(motion.matches){restore();previousEdge=-1;previousProgress=-1;return;}
   const viewport=document.documentElement.clientWidth;
   const gutter=Math.max(0,(viewport-shell.clientWidth)/2);
   const scroll=Math.max(0,window.scrollY);
   if(tabs&&page){
    const top=Math.max(0,document.querySelector('.ww-nav')?.getBoundingClientRect().bottom??74);
    hero.style.setProperty('--ww-cinema-top',top+'px');hero.style.marginTop='0';page.style.paddingTop=top+'px';
    const shown=tabs.contains(document.activeElement)?1:Math.min(1,Math.max(0,scroll/104));
    Object.assign(tabs.style,{position:'fixed',top:top+'px',left:'0',right:'0',zIndex:'900',margin:'0',padding:'8px '+Math.max(12,(viewport-1240)/2)+'px',background:'var(--ww-cream)',opacity:String(shown),translate:'0 '+(-12*(1-shown))+'px',pointerEvents:shown>=.92?'auto':'none'});
    tabs.dataset.cinemaRevealed=String(shown>=.92);
   }

   const linear=Math.min(1,scroll/Math.max(160,Math.min(350,window.innerHeight*.42)));
   const progress=linear*linear*(3-2*linear),edge=Math.round(gutter*(1-progress)*10)/10;
   if(edge!==previousEdge){hero.style.setProperty('--ww-cinema-edge',edge+'px');previousEdge=edge;}
   if(progress!==previousProgress){hero.style.setProperty('--ww-cinema-progress',String(progress));previousProgress=progress;}
   next=shell.querySelector('[data-cinema-next]');
   if(next instanceof HTMLElement){
    const incoming=next.contains(document.activeElement)?1:Math.max(0,Math.min(1,(window.innerHeight-next.getBoundingClientRect().top)/(window.innerHeight*.32)));
    next.style.opacity=String(.86+.14*incoming);next.style.translate='0 '+(10*(1-incoming))+'px';
   }
  };
  const request=()=>{if(frame===null)frame=requestAnimationFrame(paint);};
  paint();window.addEventListener('scroll',request,{passive:true});window.addEventListener('resize',request);shell.addEventListener('focusin',request);shell.addEventListener('focusout',request);motion.addEventListener('change',request);
  const observer=new ResizeObserver(request);observer.observe(shell);
  return()=>{window.removeEventListener('scroll',request);window.removeEventListener('resize',request);shell.removeEventListener('focusin',request);shell.removeEventListener('focusout',request);motion.removeEventListener('change',request);observer.disconnect();if(frame!==null)cancelAnimationFrame(frame);restore();};
 },[enabled]);
 return ref;
}
