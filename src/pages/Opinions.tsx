import {useEffect,useState} from 'react';
import CollapsiblePanel from '../components/CollapsiblePanel';

type Opinion = { horizon: string; author: string; displayName: string; direction: string; summary: string; postedAt: string; url: string; archive?: string };
type Group = { scope: string; subject: string; latestAuthorCounts: [number, number, number]; opinions: Opinion[] };
export type OpinionReport = { asOf: string | null; groups: Group[] };
const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeZone: 'Asia/Shanghai' });
const sides = ['多', '空', '中性'];

export default function Opinions(initial: OpinionReport) {
  const [{asOf,groups},setReport]=useState(initial);
  useEffect(()=>{
    let active: AbortController | null=null;
    const update=async()=>{
      if(active || document.visibilityState==='hidden') return;
      const request=new AbortController();active=request;
      try {
        const response=await fetch('/api/opinions',{signal:request.signal});
        if(!response.ok) return;
        const {data}=await response.json() as {data?: OpinionReport};
        if(!request.signal.aborted && data && Array.isArray(data.groups) && data.groups.every(group => Array.isArray(group.latestAuthorCounts))) setReport(data);
      } catch { /* Retain the last published snapshot. */ }
      finally { if(active===request) active=null; }
    };
    void update();
    const timer=setInterval(update,120_000);
    document.addEventListener('visibilitychange',update);
    return ()=>{active?.abort();clearInterval(timer);document.removeEventListener('visibilitychange',update);};
  },[]);
  const authors = new Set(groups.flatMap(group => group.opinions.map(item => item.author.toLowerCase()))).size;
  const readout = asOf && <div className="opinions-title-meta">
    <span>{authors} 位博主</span><time dateTime={asOf}>{date.format(new Date(asOf))}</time>
  </div>;
  return <div id="opinions" className="home-opinions">
    <CollapsiblePanel panelKey="opinions" title="博主观点" readout={readout}>
        {!groups.length ? <p className="opinions-empty">暂无观点</p> :
          <div className="opinions-grid">{['大盘', '板块'].map(scope => {
            const current = groups.filter(group => group.scope === scope);
            return current.length ? <section key={scope} aria-label={scope} className="opinions-scope">
              <h3>{scope}</h3>
              {current.map(({ subject, latestAuthorCounts: counts, opinions }) => {
                const total = counts.reduce((sum, count) => sum + count, 0);
                return <details key={subject} className="opinion-group">
                  <summary>
                    <strong className="opinion-symbol">{subject}</strong>
                    {total > 0 && <span className="opinion-distribution">
                      <span className="opinion-bar" aria-hidden="true">{counts.map((count, i) => count > 0 &&
                        <span key={i} data-side={i} style={{flexGrow: count}} />)}</span>
                      <span className="opinion-counts">{sides.map((side, i) => counts[i] > 0 &&
                        <span key={side} data-side={i}><b>{counts[i]}</b> {side}</span>)}</span>
                    </span>}
                  </summary>
                  <ul>{opinions.map(opinion => <li key={opinion.horizon + ":" + opinion.author.toLowerCase()}>
                    <div className="opinion-meta">
                      <strong>{opinion.displayName}</strong>
                      <span data-side={sides.indexOf(opinion.direction)}>{opinion.direction}</span>
                      <time dateTime={opinion.postedAt}>{date.format(new Date(opinion.postedAt))}</time>
                    </div>
                    <p>{opinion.summary}</p>
                    <div className="opinion-links">
                      <a href={opinion.url}>原帖<span className="sr-only"> {opinion.displayName}</span></a>
                      {opinion.archive && <a href={opinion.archive}>公开存档</a>}
                    </div>
                  </li>)}</ul>
                </details>;
              })}
            </section> : null;
          })}</div>}
    </CollapsiblePanel>
  </div>;
}
