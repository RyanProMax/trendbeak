import ValuationMap from './ValuationMap';
import CollapsiblePanel from './CollapsiblePanel';
import { useEffect, useRef, useState } from 'react';
import './market-overview.css';
import { validChinaOverview, valuationRowsForDate, type IndexValuation } from '../lib/china-overview';
export type { IndexValuation } from '../lib/china-overview';

/** Dates and ranks come from the prepared view; readers never calculate ranks. */
export default function IndexValuations({ rows: availableRows, date }: { rows: IndexValuation[]; date?: string }) {
  type Result={date:string;rows:IndexValuation[];error:boolean;expires:number};
  const cache=useRef(new Map<string,Result>());
  const [loaded,setLoaded]=useState<Result|null>(null);
  const needsHistory=!!date&&availableRows.some(row=>row.date!==date);
  useEffect(()=>{
    if(!date||!needsHistory)return;
    const cached=cache.current.get(date);
    if(cached&&cached.expires>Date.now()){setLoaded(cached);return;}
    const controller=new AbortController();let active=true;
    const save=(rows:IndexValuation[],error:boolean)=>{
      if(!active)return;
      const result={date,rows,error,expires:Date.now()+(error?30000:300000)};
      cache.current.delete(date);cache.current.set(date,result);
      while(cache.current.size>366)cache.current.delete(cache.current.keys().next().value!);
      setLoaded(result);
    };
    const timer=setTimeout(()=>{void (async()=>{try{
      const response=await fetch(`/api/valuations/CN?date=${encodeURIComponent(date)}`,{signal:controller.signal});
      if(!response.ok)throw Error('Valuation unavailable');
      const {data}=await response.json() as {data:{date:string;rows:IndexValuation[]}};
      if(data?.date!==date||!Array.isArray(data.rows)||data.rows.some((row:IndexValuation)=>row.date!==date)||!validChinaOverview({sourceIds:{},history:{},valuations:{sourceId:'efunds_index',period:'近十年内 · 独立分位',rows:data.rows}},date))throw Error('Invalid valuation');
      save(data.rows,false);
    }catch{save([],true);}})();},150);
    return()=>{active=false;clearTimeout(timer);controller.abort();};
  },[date,needsHistory]);
  const candidate=date?cache.current.get(date):undefined;
  // Expiry gates requests on date visits, never hides an already displayed result.
  const result=candidate??(loaded&&loaded.date===date?loaded:null);
  const historical=result?.rows??[];
  const exactRows=availableRows.map(row=>{if(row.date===date)return row;const candidate=historical.find(candidate=>candidate.code===row.code);return candidate?{...candidate,name:row.name,code:row.code}:row;});
  const rows = date ? valuationRowsForDate(exactRows, date) : exactRows;
  const status=!needsHistory?'':!result?'正在读取估值数据':result.error?'估值数据暂不可用':!exactRows.some(row=>row.date===date)?'该日期暂无估值数据':'';
  return <CollapsiblePanel panelKey="valuations" title="指数估值" className="index-valuations">
    <ValuationMap rows={rows} date={date ?? (rows.every(row=>row.date===rows[0]?.date) ? rows[0]?.date : undefined)} status={status} />
  </CollapsiblePanel>;
}
