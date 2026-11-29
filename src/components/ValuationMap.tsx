import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { displayDate, valuationMetric } from '../lib/market-format';
import type { IndexValuation } from '../lib/china-overview';
import type { ValuationPoint, mountValuationScatter } from './valuation-scatter';
import { usePanelVisible } from './CollapsiblePanel';
import './valuation-map.css';

const valid = (value: number | null): value is number =>
  value !== null && Number.isFinite(value) && value >= 0 && value <= 100;
const compactNames: Record<string, string> = {
  '000688': '科创50', '000905': '中证500', '399001': '深证成指', '399005': '中小100',
};

export function valuationPoints(rows: IndexValuation[]): ValuationPoint[] {
  return rows.flatMap(row => {
    const pb = row.pb.percentile, ps = row.ps.percentile;
    if (!valid(pb) || !valid(ps)) return [];
    const name = compactNames[row.code] ?? row.name.replace(/指数$/, '');
    return [{ code:row.code,name,pb,ps,pbLabel:valuationMetric(row.pb.value,pb),psLabel:valuationMetric(row.ps.value,ps),low:pb < 20 && ps < 20 }];
  });
}

export default function ValuationMap({ rows, date, status }: { rows: IndexValuation[]; date?: string; status?: string }) {
  const points = useMemo(() => valuationPoints(rows), [rows]);
  const selected = useRef(-1);
  const [failed, setFailed] = useState(false);
  const [controller, setController] = useState<ReturnType<typeof mountValuationScatter> | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const visible = usePanelVisible(), hasPoints = points.length > 0;
  useEffect(() => {
    const node = host.current;
    if (!visible || !hasPoints || !node || typeof ResizeObserver === 'undefined' || !node.clientWidth) return;
    let cancelled = false, mount: ReturnType<typeof mountValuationScatter> | undefined;
    const load = () => void import('./valuation-scatter').then(({mountValuationScatter}) => {
      if (cancelled) return;
      mount = mountValuationScatter(node);
      setController(mount);
    }).catch(() => { if (!cancelled) setFailed(true); });
    const visibility = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      visibility?.disconnect();
      load();
    }, {rootMargin:'125px'});
    if (visibility) visibility.observe(node); else load();
    return () => {
      cancelled = true;
      visibility?.disconnect();
      mount?.dispose();
      setController(current => current === mount ? null : current);
    };
  }, [hasPoints,visible]);
  useEffect(() => { selected.current = -1; controller?.update(points); }, [controller,points]);

  const dateLabel = date ? displayDate(date, true) : undefined;
  if (!hasPoints || failed) return <p className="valuation-status" aria-live="polite" data-valuation-date={date}
    aria-label={dateLabel ? `${dateLabel}：${status || (failed ? '图表暂不可用' : '暂无数据')}` : undefined}>{status || (failed ? '图表暂不可用' : '—')}</p>;
  const description = points.map(p => `${p.name}，PB ${p.pbLabel}，PS ${p.psLabel}`).join('；');
  function inspect(event: KeyboardEvent<HTMLDivElement>) {
    if (!controller) return;
    const last = points.length - 1, key = event.key;
    if (key === 'Escape') selected.current = -1;
    else if (key === 'Home') selected.current = 0;
    else if (key === 'End') selected.current = last;
    else if (key === 'ArrowRight' || key === 'ArrowDown') selected.current = selected.current >= last ? 0 : selected.current + 1;
    else if (key === 'ArrowLeft' || key === 'ArrowUp') selected.current = selected.current <= 0 ? last : selected.current - 1;
    else return;
    event.preventDefault();
    controller.select(points[selected.current]?.code ?? null, true);
  }
  return <div className="valuation-map" data-valuation-date={date}>
    <span className="valuation-map-axis">市销率（PS）</span>
    <div className="valuation-map-plot" ref={host} role="img" tabIndex={0}
      aria-label={`市净率和市销率历史分位散点图${dateLabel ? `，${dateLabel}` : ''}：${description}`}
      onKeyDown={inspect} onBlur={() => { selected.current=-1; controller?.select(null); }} />
  </div>;
}
