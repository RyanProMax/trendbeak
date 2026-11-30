import {useEffect,useMemo,useState} from 'react';
import {ExternalLink} from 'lucide-react';
import CollapsiblePanel from '../components/CollapsiblePanel';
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

const avatarSrc = (id: string) => id === 'aleabitoreddit'
  ? '/opinion-avatars/aleabitoreddit-profile.jpg' : `/opinion-avatars/${id}.jpg`;

const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Shanghai' });

function OpinionAuthor({id, name, topics}: ReturnType<typeof opinionsByAuthor>[number]) {
  const rows = topics.flatMap(({scope, subject, stances}) => stances.map(opinion => ({scope, subject, opinion})))
    .sort((a,b) => Date.parse(b.opinion.postedAt) - Date.parse(a.opinion.postedAt));
  return <section className="opinion-person">
    <h4 className="opinion-author">
      <span className="opinion-avatar" aria-hidden="true">
        {[...name.trim()][0]?.toUpperCase()}
        {avatarHandles.has(id) && <img src={avatarSrc(id)} alt="" width={28} height={28}
          loading="lazy" decoding="async" onError={event=>{event.currentTarget.hidden=true;}} />}
      </span>
      <span>{name}</span>
    </h4>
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
}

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
  const lanes = sides.map(side => authors.filter(author => author.vote === side));
  const counts = lanes.map(lane => lane.length);
  const mixed = authors.filter(author => author.vote === null);
  const laneName = ['多头', '空头', '中性'];
  return <div id="opinions" className="home-opinions">
    {!authors.length ? <><h2 className="opinions-heading">博主观点</h2><p className="opinions-empty">暂无观点</p></> :
      <CollapsiblePanel panelKey="opinions" title="博主观点" readout={<>
          <span className="opinion-counts">{sides.map((side, i) =>
            <span key={side} data-side={i}><b>{counts[i]}</b> {side}</span>)}</span>
          {counts.some(Boolean) && <span className="opinion-bar" aria-hidden="true">{counts.map((count, i) => count > 0 &&
            <span key={i} data-side={i} style={{flexGrow: count}} />)}</span>}
      </>}>
        <div className="opinion-lanes">
          {sides.map((side, i) => lanes[i].length > 0 &&
            <section key={side} className="opinion-lane" data-lane={i} aria-label={laneName[i]}>
              <h3 className="opinion-lane-heading" data-side={i}>{laneName[i]}</h3>
              {lanes[i].map(author => <OpinionAuthor key={author.id} {...author} />)}
            </section>)}
          {mixed.length > 0 && <div className="opinion-lane" data-lane="mixed">{mixed.map(author => <OpinionAuthor key={author.id} {...author} />)}</div>}
        </div>
      </CollapsiblePanel>}
  </div>;
}
