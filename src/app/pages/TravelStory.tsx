import {useEffect,useRef} from 'react';
import {Link} from 'react-router-dom';
import './travel-story.css';

export type TravelChapter={
 id:string;label:string;title:string;text:string;src:string;alt:string;
 to:string;action:string;steps?:readonly string[];
};

export default function TravelStory({id,title,intro,chapters}:{
 id:string;title:string;intro:string;chapters:readonly TravelChapter[];
}){
 const trail=useRef<HTMLElement>(null);
 useEffect(()=>{
  const el=trail.current;
  if(!el||typeof IntersectionObserver==='undefined'||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
  const observer=new IntersectionObserver(entries=>{
   for(const entry of entries){
    if(!entry.isIntersecting)continue;
    entry.target.setAttribute('data-arrived','true');
    observer.unobserve(entry.target);
   }
  },{threshold:.2});
  el.querySelectorAll('[data-story-chapter]').forEach(chapter=>observer.observe(chapter));
  return ()=>observer.disconnect();
 },[]);
 return <section ref={trail} className="ww-travel-story" id={id} aria-labelledby={id+'-title'}>
  <header className="ww-story-opening">
   <span className="ww-kicker">THE JOURNEY</span>
   <h2 id={id+'-title'}>{title}</h2>
   <p>{intro}</p>
  </header>
  <nav className="ww-chapter-nav" aria-label="Travel story chapters">
   {chapters.map((chapter,index)=><a key={chapter.id} href={'#'+id+'-'+chapter.id}><span aria-hidden="true">{String(index+1).padStart(2,'0')}</span>{chapter.label}</a>)}
  </nav>
  <ol className="ww-chapter-list">
   {chapters.map((chapter,index)=><li data-story-chapter key={chapter.id} className="ww-story-chapter" id={id+'-'+chapter.id}>
    <figure className="ww-chapter-art">
     <img src={chapter.src} alt={chapter.alt} width={1200} height={800} loading="lazy" decoding="async"/>
     <figcaption aria-hidden="true"><span>CHAPTER {String(index+1).padStart(2,'0')}</span><strong>{chapter.label}</strong></figcaption>
    </figure>
    <div className="ww-chapter-copy">
     <span className="ww-chapter-number" aria-hidden="true">{String(index+1).padStart(2,'0')}<small> / {String(chapters.length).padStart(2,'0')}</small></span>
     <h3>{chapter.title}</h3>
     <p>{chapter.text}</p>
     {chapter.steps&&<ul>{chapter.steps.map(step=><li key={step}>{step}</li>)}</ul>}
     <Link className="ww-chapter-link" to={chapter.to}>{chapter.action}<span aria-hidden="true">→</span></Link>
    </div>
   </li>)}
  </ol>
 </section>;
}
