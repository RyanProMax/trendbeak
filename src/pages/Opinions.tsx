import {useEffect,useMemo,useState} from 'react';
import {ExternalLink} from 'lucide-react';
import {opinionsByAuthor, sides, type OpinionReport} from '../lib/opinions-by-author';
export type { OpinionReport } from '../lib/opinions-by-author';

function OpinionSource({summary,url}: {summary: string; url: string}) {
  const last = summary.match(/.$/su)?.[0] ?? '';
  return <a className="opinion-source" href={url}>
    {summary.slice(0, summary.length - last.length)}<span className="opinion-source-tail">
      {last}<ExternalLink className="opinion-source-icon" size={14} aria-hidden="true" />
    </span>
  </a>;
}

const avatarHandles = new Set(['aleabitoreddit', 'artofspecuycky', 'cc235169', 'iiiinvest', 'thankucrypto', 'xiaomustock']);

const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Shanghai' });

export default function Opinions(initial: OpinionReport) {
  const [{groups},setReport]=useState(initial);
  useEffect(()=>{
    let active: AbortController | null=null;
    const update=async()=>{
      if(active || document.visibilityState==='hidden') return;
      const request=new AbortController();active=request;
      try {
        const response=await fetch('/api/opinions',{signal:request.signal});
        if(!response.ok) return;
        const {data}=await response.json() as {data?: OpinionReport};
        if(!request.signal.aborted && data && Array.isArray(data.groups) && data.groups.every(group => Array.isArray(group.opinions))) setReport(data);
      } catch { /* Retain the last published snapshot. */ }
      finally { if(active===request) active=null; }
    };
    void update();
    const timer=setInterval(update,120_000);
    document.addEventListener('visibilitychange',update);
    return ()=>{active?.abort();clearInterval(timer);document.removeEventListener('visibilitychange',update);};
  },[]);
  const authors = useMemo(() => opinionsByAuthor(groups), [groups]);
  const counts = sides.map(side => authors.filter(author => author.vote === side).length);
  return <div id="opinions" className="home-opinions">
    {!authors.length ? <><h2 className="opinions-heading">博主观点</h2><p className="opinions-empty">暂无观点</p></> :
      <details className="opinion-group">
        <summary>
          <span className="opinions-heading">博主观点</span>
          <span className="opinion-counts">{sides.map((side, i) =>
            <span key={side} data-side={i}><b>{counts[i]}</b> {side}</span>)}</span>
          {counts.some(Boolean) && <span className="opinion-bar" aria-hidden="true">{counts.map((count, i) => count > 0 &&
            <span key={i} data-side={i} style={{flexGrow: count}} />)}</span>}
        </summary>
        {authors.map(({id, name, topics}) => {
          const rows = topics.flatMap(({scope, subject, stances}) => stances.map(opinion => ({scope, subject, opinion})))
            .sort((a,b) => Date.parse(b.opinion.postedAt) - Date.parse(a.opinion.postedAt));
          return <section key={id} className="opinion-person">
            <h3 className="opinion-author">
              <span className="opinion-avatar" aria-hidden="true">
                {[...name.trim()][0]?.toUpperCase()}
                {avatarHandles.has(id) && <img src={`/opinion-avatars/${id}.jpg`} alt="" width={28} height={28}
                  loading="lazy" decoding="async" onError={event=>{event.currentTarget.hidden=true;}} />}
              </span>
              <span>{name}</span>
            </h3>
            <ol className="opinion-timeline">{rows.map(({scope, subject, opinion}) =>
              <li key={scope + ':' + subject + ':' + opinion.direction} className="opinion-card"
                data-stance={sides.indexOf(opinion.direction)}>
                <div className="opinion-meta">
                  <time dateTime={opinion.postedAt}>{date.format(new Date(opinion.postedAt))}</time>
                  <span data-side={sides.indexOf(opinion.direction)}>{opinion.direction}</span>
                  <strong>{subject}</strong>
                </div>
                <p><OpinionSource summary={opinion.summary} url={opinion.url} /></p>
              </li>
            )}</ol>
          </section>;
        })}
      </details>}
  </div>;
}
