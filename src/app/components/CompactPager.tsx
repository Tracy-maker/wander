type CompactPagerProps = {
 page: number;
 pageSize: number;
 total: number;
 label: string;
 previousLabel: string;
 nextLabel: string;
 onPageChange: (page: number) => void;
};

export function pageWindow(page: number, pageSize: number, total: number) {
 const lastPage=Math.max(0,Math.ceil(total/pageSize)-1);
 const current=Math.max(0,Math.min(page,lastPage));
 return {current,lastPage,start:current*pageSize,end:Math.min((current+1)*pageSize,total)};
}

export default function CompactPager({page,pageSize,total,label,previousLabel,nextLabel,onPageChange}: CompactPagerProps) {
 const {current,lastPage,start,end}=pageWindow(page,pageSize,total);
 if(lastPage===0)return null;
 const range=start+1===end?String(end):`${start+1}–${end}`;
 return <nav className="ww-month-pagination" aria-label={label}>
  <button type="button" disabled={current===0} aria-label={previousLabel} onClick={()=>onPageChange(current-1)}>‹ Prev</button>
  <span aria-live="polite">{range} of {total}</span>
  <button type="button" disabled={current===lastPage} aria-label={nextLabel} onClick={()=>onPageChange(current+1)}>Next ›</button>
 </nav>;
}
