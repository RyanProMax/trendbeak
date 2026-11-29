import ValuationMap from './ValuationMap';
import { useEffect, useRef, useState } from 'react';
import CollapsiblePanel from './CollapsiblePanel';
import { US_VALUATION_THEMES, heldUSThemeSource, validUSThemeValuation, type USThemeValuation } from '../lib/us-theme-valuations';
import './market-overview.css';

type Result = { date: string; rows: USThemeValuation[]; error: boolean; expires: number };
const allowedCodes = new Set<string>(US_VALUATION_THEMES.filter(([code,,,group]) =>
  (group === 'ai' || group === 'broad') && code !== 'STXWSML' && !heldUSThemeSource(code)).map(([code])=>code));

export default function USThemeValuations({ date }: { date: string }) {
  const cache = useRef(new Map<string, Result>()), [loaded, setLoaded] = useState<Result | null>(null), [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === 'visible') setRefresh(n => n + 1); }, 300000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const cached = cache.current.get(date);
    if (cached && cached.expires > Date.now()) { setLoaded(cached); return; }
    const controller = new AbortController(); let active = true;
    const save = (rows: USThemeValuation[], error: boolean) => {
      if (!active) return;
      const result = { date, rows, error, expires: Date.now() + (error ? 30000 : 300000) };
      cache.current.delete(date); cache.current.set(date, result);
      while (cache.current.size > 366) cache.current.delete(cache.current.keys().next().value!);
      setLoaded(result);
    };
    const timer = setTimeout(() => { void (async () => {
      try {
        const response = await fetch(`/api/valuations/US/themes?date=${encodeURIComponent(date)}&view=dram-holdings-v2&rights=2026-11-10`, { signal: controller.signal });
        if (!response.ok) throw Error('Theme valuations unavailable');
        const { data } = await response.json() as { data: { date: string; rows: USThemeValuation[] } };
        if (data?.date !== date || !Array.isArray(data.rows) || data.rows.length > US_VALUATION_THEMES.length || new Set(data.rows.map(r => r?.code)).size !== data.rows.length || data.rows.some(r => !heldUSThemeSource(r?.code) && !validUSThemeValuation(r, date))) throw Error('Invalid theme valuations');
        save(data.rows.filter(r => !heldUSThemeSource(r.code)), false);
      } catch { save([], true); }
    })(); }, 150);
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [date, refresh]);
  const result = cache.current.get(date) ?? (loaded?.date === date ? loaded : null);
  const visibleRows = result?.rows.filter(row => allowedCodes.has(row.code)) ?? [];
  const status = !result ? '正在读取估值数据' : result.error ? '估值数据暂不可用' : '';
  return <CollapsiblePanel panelKey="us-valuations" title="指数与主题估值" className="index-valuations us-theme-valuations">
    <ValuationMap rows={visibleRows} date={date} status={status} />
  </CollapsiblePanel>;
}
