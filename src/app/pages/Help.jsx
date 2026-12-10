import React from 'react';
import {Link} from 'react-router-dom';
import './help.css';

const steps=[
 {title:'Find a place',text:'Open Food or Things to do and search for a city.',href:'/attractions',label:'Find things to do'},
 {title:'Tap Save',text:'Like a place or event? Tap Save to keep it.',href:'/events',label:'Browse events'},
 {title:'Open My Trip',text:'Find your saved places, set a budget and add expenses.',href:'/trip',label:'Open My Trip'}
];

export default function Help(){
 return <main className="ww-page ww-quick-start"><div className="ww-shell">
  <header className="ww-heading"><div><span className="ww-kicker">QUICK START</span><h1>Plan your first trip.</h1><p>Pick a city, save a place and find it in My Trip.</p></div></header>
  <ol className="ww-start-steps">{steps.map((step,index)=><li className="ww-panel" key={step.title}>
   <span className="ww-start-number" aria-hidden="true">{index+1}</span>
   <h2>{step.title}</h2><p>{step.text}</p><Link to={step.href}>{step.label}</Link>
  </li>)}</ol>
  <section className="ww-panel ww-start-note" aria-labelledby="quick-start-pip">
   <h2 id="quick-start-pip">Want a hand from Pip?</h2>
   <p>Try: “Plan two days in Melbourne for AUD 250.” If Pip gives you a draft, review it before saving. You can use My Trip without Pip.</p>
   <button type="button" className="ww-secondary" onClick={()=>window.dispatchEvent(new Event('pip-open'))}>Ask Pip</button>
   <Link to="/trip/pip/preview">See a sample plan</Link>
  </section>
  <p className="ww-small ww-start-bottom">No account needed. Saved places and budgets stay in this browser.</p>
 </div></main>;
}
