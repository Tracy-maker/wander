import PublicArtwork from "../components/PublicArtwork";
import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import './home-start.css';
import './travel-story.css';
import './home-cinema.css';

export type TravelChapter={
 id:string;label:string;title:string;text:string;src:string;alt:string;width:number;height:number;
 to:string;action:string;steps?:readonly string[];
};

export default function TravelStory({id,title,intro,chapters}:{
 id:string;title:string;intro:string;chapters:readonly TravelChapter[];
}){
 const trail=useRef<HTMLElement>(null);
 const [current,setCurrent]=useState<string|null>(null);
 useEffect(()=>{
  const el=trail.current;
  if(!el)return;
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  const rows=Array.from(el.querySelectorAll<HTMLElement>('[data-cinema-row]'));
  const sections=Array.from(el.querySelectorAll<HTMLElement>('[data-story-chapter]'));
  const cover=el.closest('.ww-quick-start')?.querySelector<HTMLElement>('[data-cinema-cover]');
  let frame:number|null=null;
  const paint=()=>{
   frame=null;
   if(cover){if(media.matches)cover.style.removeProperty('--retreat');else cover.style.setProperty('--retreat',String(Math.min(1,scrollY/Math.max(1,cover.offsetHeight*.8))));}
   const positions=rows.map(row=>Math.max(0,Math.min(1,(innerHeight-row.getBoundingClientRect().top)/(innerHeight*.72))));
   rows.forEach((row,i)=>media.matches?row.style.removeProperty('--arrival'):row.style.setProperty('--arrival',String(positions[i])));
   setCurrent(sections.filter(section=>section.getBoundingClientRect().top<innerHeight*.5).at(-1)?.id??null);
  };
  const update=()=>{if(frame===null)frame=requestAnimationFrame(paint);};
  update();window.addEventListener('scroll',update,{passive:true});window.addEventListener('resize',update);media.addEventListener('change',update);
  return ()=>{if(frame!==null)cancelAnimationFrame(frame);window.removeEventListener('scroll',update);window.removeEventListener('resize',update);media.removeEventListener('change',update);};
 },[]);
 return <section ref={trail} className="ww-travel-story ww-home" id={id} aria-labelledby={id+'-title'}>
  <header className="ww-story-opening">
   <span className="ww-kicker">THE USER GUIDE</span>
   <h2 id={id+'-title'}>{title}</h2>
   <p>{intro}</p>
  </header>
  <nav className="ww-chapter-nav" aria-label="Travel story chapters">
   {chapters.map(chapter=><a className="ww-story-nav-link" key={chapter.id} aria-current={current===id+'-'+chapter.id?'location':undefined} href={'#'+id+'-'+chapter.id}>{chapter.label}</a>)}
  </nav>
  <ol className="ww-chapter-list">
   {chapters.map(chapter=><li data-story-chapter key={chapter.id} className="ww-story-chapter" id={id+'-'+chapter.id}>
    <figure className="ww-chapter-art ww-home-scene-art" data-cinema-row>
     <PublicArtwork src={chapter.src} alt={chapter.alt} width={chapter.width} height={chapter.height} loading="lazy" decoding="async"/>
     
    </figure>
    <div className="ww-chapter-copy ww-home-scene-caption" data-cinema-row>
     <div data-guide-copy><span className="ww-kicker">{chapter.label}</span><h3>{chapter.title}</h3></div>
     <div data-guide-copy><p>{chapter.text}</p>
     {chapter.steps&&<ul>{chapter.steps.map(step=><li key={step}>{step}</li>)}</ul>}
     <Link className="ww-chapter-link" to={chapter.to}>{chapter.action}<span aria-hidden="true">→</span></Link></div>
    </div>
   </li>)}
  </ol>
 </section>;
}
