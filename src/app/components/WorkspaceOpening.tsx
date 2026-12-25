import {useEffect,useState} from 'react';

/** Decorative, same-origin startup illustration; never controls auth or timing. */
export default function WorkspaceOpening(){
 const [motion,setMotion]=useState(()=>typeof window!=='undefined'&&window.matchMedia('(prefers-reduced-motion: no-preference)').matches);
 useEffect(()=>{
  const preference=window.matchMedia('(prefers-reduced-motion: no-preference)');
  const change=()=>setMotion(preference.matches);
  preference.addEventListener('change',change);change();
  return()=>preference.removeEventListener('change',change);
 },[]);
 return <main className="ww-page" data-ww-route-loading>
  <div className="ww-balance ww-story-opening" role="status" aria-live="polite">
   <svg viewBox="0 0 560 300" width="100%" aria-hidden="true" focusable="false">
    <defs>
     <radialGradient id="ww-opening-sky"><stop stopColor="#e6ede2"/><stop offset="1" stopColor="#e6ede2" stopOpacity="0"/></radialGradient>
     <linearGradient id="ww-opening-paper" x2=".9" y2="1"><stop stopColor="#fffaf0"/><stop offset="1" stopColor="#e4e9d8"/></linearGradient>
    </defs>
    <ellipse cx="280" cy="150" rx="208" ry="137" fill="url(#ww-opening-sky)"/>
    <circle cx="280" cy="132" r="108" fill="none" stroke="#b6c9bb" strokeDasharray="3 7"/>
    <g fill="none" stroke="#c0cec1" strokeWidth="1.4">
     <path d="M92 113q14-15 27 0q16-8 23 4M412 81q12-12 24 0q10-7 19 3"/>
     <path d="M111 183l7 0m-3-3v6M435 156l8 0m-4-4v8"/>
    </g>
    <g stroke="#b5c8b6" strokeLinejoin="round" strokeWidth="1.5">
     <path d="M170 190L230 164L289 185L353 157L406 176L388 237L325 253L266 232L204 253Z" fill="url(#ww-opening-paper)"/>
     <path d="M230 164L204 253L266 232L289 185M353 157L325 253L388 237L406 176" fill="#e3e9d8" stroke="none"/>
     <path d="M191 215l26-12 28 8 31-13 28 14 32-12 27 7 25-17M215 239l31-10 25 6 34-8 23 9 38-10" fill="none" stroke="#aabfab"/>
     <path d="M230 164L204 253M289 185L266 232M353 157L325 253" fill="none"/>
    </g>
    <path d="M219 229C246 217 242 184 277 206s50 17 67-10l22-12" fill="none" stroke="#246760" strokeWidth="3" strokeLinecap="round" strokeDasharray="5 7">
     {motion&&<animate attributeName="stroke-dashoffset" from="12" to="0" dur="1.9s" repeatCount="indefinite"/>}
    </path>
    <circle cx="219" cy="229" r="5" fill="#d77f68" stroke="#fffaf0" strokeWidth="2"/>
    <path d="M366 160a12 12 0 0 0-12 12c0 7 12 21 12 21s12-14 12-21a12 12 0 0 0-12-12Z" fill="#d77f68" stroke="#fffaf0" strokeWidth="2"/>
    <circle cx="366" cy="172" r="4" fill="#fffaf0"/>
    <g>
     {motion&&<animateTransform attributeName="transform" type="translate" values="0 0;0 -7;0 0" dur="3.2s" repeatCount="indefinite" keyTimes="0;.5;1" calcMode="spline" keySplines=".4 0 .6 1;.4 0 .6 1"/>}
     <image href="/guide/pip-storybook-blue.webp" x="205" y="45" width="155" height="115"/>
    </g>
    <g transform="translate(394 112)">
     <circle r="28" fill="#246760"/>
     <circle r="21" fill="none" stroke="#fffef6" strokeWidth="1.3"/>
     <g fill="#fffef6">
      {motion&&<animateTransform attributeName="transform" type="rotate" values="-16;13;-16" dur="3.2s" repeatCount="indefinite"/>}
      <path d="M11-11L4 4L-11 11L-4-4Z"/>
      <circle r="2" fill="#246760"/>
     </g>
    </g>
   </svg>
   <p className="ww-kicker">Explore your way</p>
   <h1 className="ww-section-title">Opening WanderWhiz…</h1>
   <p className="ww-reading-note">Pip is getting your journey ready. Keeping your travel records private.</p>
  </div>
 </main>;
}
