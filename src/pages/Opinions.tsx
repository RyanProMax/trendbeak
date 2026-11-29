import {useEffect,useState} from 'react';
import CollapsiblePanel from '../components/CollapsiblePanel';

type Opinion = { horizon: string; author: string; displayName: string; direction: string; summary: string; postedAt: string; url: string; archive?: string };
type Horizon = { horizon: string; counts: number[]; consensus: string | null };
type Group = { scope: string; subject: string; byHorizon: Horizon[]; opinions: Opinion[] };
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
        if(!request.signal.aborted && data && Array.isArray(data.groups) && data.groups.every(group => Array.isArray(group.byHorizon))) setReport(data);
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
              {current.map(({ subject, byHorizon, opinions }) => <details key={subject} className="opinion-group">
                <summary>
                  <strong className="opinion-symbol">{subject}</strong>
                  <span className="opinion-horizons">{byHorizon.map(({horizon, counts, consensus}) =>
                    <span key={horizon} className="opinion-horizon">
                      <span className="opinion-consensus" data-side={consensus === '偏多' ? 0 : consensus === '偏空' ? 1 : undefined} data-direction={Boolean(consensus)}>
                        {horizon}{consensus === '多空分歧' ? ' · 多空分歧' : consensus}
                      </span>
                      <span className="opinion-counts">{sides.map((side, i) => counts[i] > 0 &&
                        <span key={side} data-side={i}><b>{counts[i]}</b> {side}</span>)}</span>
                    </span>)}</span>
                </summary>
                <ul>{opinions.map(opinion => <li key={opinion.horizon + ":" + opinion.author.toLowerCase()}>
                  <div className="opinion-meta">
                    <strong>{opinion.displayName}</strong>
                    <span data-side={sides.indexOf(opinion.direction)}>{opinion.direction}</span>
                    {opinion.horizon !== '未注明' && <span>{opinion.horizon}</span>}
                    <time dateTime={opinion.postedAt}>{date.format(new Date(opinion.postedAt))}</time>
                  </div>
                  <p>{opinion.summary}</p>
                  <div className="opinion-links">
                    <a href={opinion.url}>原帖<span className="sr-only"> {opinion.displayName}</span></a>
                    {opinion.archive && <a href={opinion.archive}>公开存档</a>}
                  </div>
                </li>)}</ul>
              </details>)}
            </section> : null;
          })}</div>}
    </CollapsiblePanel>
  </div>;
}
