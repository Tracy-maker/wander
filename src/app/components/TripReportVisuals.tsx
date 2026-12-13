import {money} from '../../utils/tripPlan.mjs';
import {tripReportDailyBars,tripReportVisitMap} from '../../utils/tripInsights';
import type {TripReportSpending} from '../../utils/tripInsights';
import {groupStopPositions,projectStopOverview} from '../../utils/stopOverviewGeometry.ts';

export function VisitedPlacesOverview({report}:{report:ReturnType<typeof tripReportVisitMap>}){
 const groups=groupStopPositions(projectStopOverview(report.points));
 if(!groups.length)return <p className="ww-small">{report.unmapped?'No confirmed visits have a matching saved map pin. Your recorded visits remain listed.':'No visits recorded yet.'}</p>;
 const viewbox='0 0 352 192';
 return <figure className="ww-report-visit-map">
  <figcaption className="ww-small">Positions from saved map pins. This schematic has no streets, routes, or live location.</figcaption>
  <svg viewBox={viewbox} role="img" aria-label="Schematic map of confirmed visits" className="ww-report-visit-plot">
   <path className="ww-report-map-grid" d="M22 48h308M22 96h308M22 144h308M88 17v156M176 17v156M264 17v156"/>
   <path className="ww-report-map-north" d="M323 48V27l-4 6m4-6 4 6"/>
   <text x="323" y="22" textAnchor="middle" className="ww-report-map-north-label">N</text>
   {groups.map(group=>{
    const {x,y}=group[0];
    return <g key={x+'/'+y} data-visit-pin="">
     <title>{group.map(point=>point.n+'. '+point.title).join(' · ')}</title>
     <circle className="ww-report-map-pin" cx={x} cy={y} r={12}/>
     <text className="ww-report-map-label" x={x} y={y} dy=".35em" textAnchor="middle">{group.length===1?group[0].n:'×'+group.length}</text>
    </g>;
   })}
  </svg>
  <ul className="ww-report-map-key" aria-label="Places shown on the map">
   {report.points.map(point=><li key={point.id}><b>{point.n}.</b> {point.title} · <time dateTime={point.date}>{point.date}</time></li>)}
  </ul>
  {report.unmapped>0&&<p className="ww-small">{report.unmapped} {report.unmapped===1?'visit is':'visits are'} listed in your report but not mapped because no matching saved pin is available.</p>}
 </figure>;
}

export function TripReportDailyCharts({spending}:{spending:TripReportSpending}){
 if(!spending.currencies.length)return <p>No linked payments recorded.</p>;
 return <>
  <p className="ww-small">Only dates with recorded payments are shown, including advance payments. Bar lengths compare days within each currency only.</p>
  {spending.currencies.map(row=><section className="ww-report-chart" key={row.currency} aria-label={'Daily payments in '+row.currency}>
   <h5>{row.currency}</h5>
   <ul className="ww-report-bar-list">{tripReportDailyBars(row.days).map(({date,amount,percent})=><li key={date}>
    <time dateTime={date}>{date}</time><strong>{money(amount,row.currency)} {row.currency}</strong>
    <span className="ww-report-chart-track" aria-hidden="true"><span style={{width:percent+'%'}}/></span>
   </li>)}</ul>
  </section>)}
 </>;
}
