import CollapsiblePanel, {PanelPreferences} from "./components/CollapsiblePanel";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  BENCHMARKS,
  type Market,
  type MarketSnapshot,
  type MarketState,
  type PageData,
} from "./market-types";
import ThemeSwitch, { useColorScheme, THEME_BOOTSTRAP } from "./components/ThemeSwitch";
import StickyHeader from "./components/StickyHeader";
import MarketSwitch from "./components/MarketSwitch";
import {useMarketMotion} from "./components/useMarketMotion";
import { CalendarSkeleton, SignalsSkeleton } from "./components/MarketSkeleton";
import YearHeatmap, { HeatLegend } from "./components/YearHeatmap";
import IndexValuations from "./components/IndexValuations";
import USThemeValuations from "./components/USThemeValuations";
import MarketTrend from "./components/MarketTrend";
import TrendRangeControl from "./components/TrendRange";
import { clampWindow, historyBounds, latestWindow, windowDays, persistTrendWindow, restoreTrendWindow, type TrendWindow } from "./lib/trend-window";
import { isExchangeClosed } from "./lib/exchange-calendar";
import { calendarForRange, shiftDate } from "./lib/chart-series";
import { rememberSnapshot, restoreSnapshot, removeStockStorage } from "./lib/browser-snapshots";
import { recordFromSnapshot, readSnapshot, validRecord, validSnapshot } from "./lib/snapshot-record";
import { DATA_VERSION, fetchQuote } from "./lib/client-version";
import { expandSnapshot } from "./lib/expand-snapshot";
import { displayDate } from "./lib/market-format";
import Opinions from "./pages/Opinions";

export type { PageData } from "./market-types";
function browserStorage() { try { return window.localStorage; } catch { return null; } }
type ViewState = MarketState & { loading: boolean };
function Dashboard({ data }: { data: PageData }) {
  const [mounted,setMounted]=useState(false);
  const [markets, setMarkets] = useState<Record<Market, ViewState>>(
    Object.fromEntries(Object.entries(data.markets).map(([m,s])=>[m,{...s,loading:!s.snapshot&&!s.error}])) as Record<Market,ViewState>,
  );
  const current = useRef(markets);
  current.current = markets;
  const [activeMarket,setActiveMarket]=useState<Market>('CN');
  const shownMarket=useRef<Market>('CN'),lastReads=useRef<Partial<Record<Market,number>>>({});
  const [selectedDates,setSelectedDates]=useState<Record<Market,string|null>>({CN:null,US:null});
  const selectedDate=selectedDates[activeMarket];
  const setSelectedDate=(value:string|null)=>setSelectedDates(old=>({...old,[activeMarket]:value}));
  const [userWindows,setUserWindows]=useState<Record<Market,TrendWindow|null>>({CN:null,US:null});
  const userWindow=userWindows[activeMarket];
  const setUserWindow=(value:TrendWindow)=>setUserWindows(old=>({...old,[activeMarket]:value}));
  const { scheme, setScheme } = useColorScheme();
  const [navigating,setNavigating] = useState(false);
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);
  const [trendReadoutTarget,setTrendReadoutTarget]=useState<HTMLDivElement|null>(null);
  const marketMotion=useRef(false),pointerInput=useRef(false);
  const [loadingCalendar,setLoadingCalendar]=useState<{market:Market;height:number}|null>(null);
  const mainRef=useMarketMotion(`${activeMarket}:${markets[activeMarket].snapshot?.instrument.symbol??'loading'}`,marketMotion);
  useEffect(()=>{
    const pointer=()=>{pointerInput.current=true;},keyboard=()=>{pointerInput.current=false;};
    window.addEventListener('pointerdown',pointer,true);window.addEventListener('keydown',keyboard,true);
    return()=>{window.removeEventListener('pointerdown',pointer,true);window.removeEventListener('keydown',keyboard,true);};
  },[]);
  const [defaultDays,setDefaultDays] = useState(365);
  const [rangeReady,setRangeReady] = useState(false);
  const marketSnapshot=markets[activeMarket].snapshot;
  const bounds=useMemo(()=>historyBounds([marketSnapshot]),[marketSnapshot]);
  const visibleBenchmarks=useMemo(()=>({CN:activeMarket==='CN'?marketSnapshot:null,US:activeMarket==='US'?marketSnapshot:null}),[activeMarket,marketSnapshot]);
  const scrollAnchor=useRef<number|null>(null);
  useLayoutEffect(()=>{
    const expanded=Object.fromEntries((["CN","US"] as Market[]).map(m=>[m,{...data.markets[m],snapshot:data.markets[m].snapshot?expandSnapshot(data.markets[m].snapshot!):null,loading:!data.markets[m].snapshot&&!data.markets[m].error}])) as Record<Market,ViewState>;
    setMarkets(expanded);setMounted(true);
    setDefaultDays(window.matchMedia("(max-width: 760px)").matches?90:365);

    setRangeReady(true);
  },[]);
  const calendarEnd = markets[activeMarket].snapshot?.asOf;
  const trendWindow = bounds?clampWindow(userWindow??latestWindow(bounds,defaultDays),bounds):null;
  const chooseWindow=useCallback((next:TrendWindow)=>{
    if(!bounds)return;const normalized=clampWindow(next,bounds),track=document.querySelector(".navigator-track")?.getBoundingClientRect();
    scrollAnchor.current=track&&window.scrollY>0&&track.bottom>0&&track.top<window.innerHeight&&(normalized.start!==trendWindow?.start||normalized.end!==trendWindow?.end)?track.top:null;
    setUserWindow(normalized);
    try { persistTrendWindow(window.sessionStorage,normalized,bounds,activeMarket); } catch { /* Optional storage. */ }
  },[activeMarket,bounds?.start,bounds?.end,trendWindow?.start,trendWindow?.end]);
  useLayoutEffect(()=>{
    if(scrollAnchor.current!==null){const top=document.querySelector(".navigator-track")?.getBoundingClientRect().top;if(top!==undefined)window.scrollBy(0,top-scrollAnchor.current);scrollAnchor.current=null;}
  },[trendWindow?.start,trendWindow?.end]);
  useEffect(()=>{
    if(!rangeReady||!userWindow||!bounds)return;const normalized=clampWindow(userWindow,bounds);
    if(normalized.start!==userWindow.start||normalized.end!==userWindow.end)setUserWindow(normalized);
    try{persistTrendWindow(window.sessionStorage,normalized,bounds,activeMarket);}catch{/* Optional storage. */}
  },[rangeReady,activeMarket,userWindow,bounds?.start,bounds?.end]);
  const restoredMarkets=useRef(new Set<Market>());
  useLayoutEffect(()=>{if(!rangeReady||!bounds||restoredMarkets.current.has(activeMarket))return;restoredMarkets.current.add(activeMarket);try{const saved=restoreTrendWindow(window.sessionStorage,bounds,activeMarket);if(saved)setUserWindows(old=>({...old,[activeMarket]:old[activeMarket]??saved}));}catch{/* Optional storage. */}},[rangeReady,activeMarket,bounds?.start,bounds?.end]);
  const windowEnd = trendWindow?.end??calendarEnd;
  const range = trendWindow?windowDays(trendWindow):defaultDays;
  const alignedDays = useMemo(()=>Object.fromEntries((["CN","US"] as Market[]).map(market=>[market,
    markets[market].snapshot&&windowEnd?calendarForRange(markets[market].snapshot!,windowEnd,range):[],
  ])),[markets,windowEnd,range]);
  useEffect(() => {
    document.querySelectorAll("[data-trend-hover]").forEach((cell) => cell.removeAttribute("data-trend-hover"));
    if (hoveredDate) document.querySelectorAll(`.calendar-section rect[data-date="${hoveredDate}"]`).forEach((cell) => cell.setAttribute("data-trend-hover", "true"));
  }, [hoveredDate, alignedDays]);
  const selectable = useCallback((date:string)=>[activeMarket].some(market=>{
    const snapshot=markets[market].snapshot;if(!snapshot||isExchangeClosed(date,market))return false;
    // Selection inspects exact dates; it never changes the shared date window.
    return alignedDays[market].some(day=>day.date===date&&day.status!=="closed") || !!bounds && date>=bounds.start && date<=bounds.end && !!snapshot.history[date];
  }),[activeMarket,bounds,markets,alignedDays]);
  const selectDate = useCallback((date: string) => {
    if (selectable(date)) setSelectedDate(date);
  }, [selectable]);
  const globalDate = selectedDate ?? calendarEnd;
  const controllers = useRef<Partial<Record<Market, AbortController>>>({});
  const load = async (market: Market) => {
    if (controllers.current[market]) return;
    const instrument = BENCHMARKS[market], controller = new AbortController();
    controllers.current[market] = controller;
    lastReads.current[market] = Date.now();
    setMarkets(states => ({...states,[market]:{...states[market],error:null,loading:true}}));
    const update = (snapshot:MarketSnapshot|null, error:string|null) =>
      setMarkets(states=>({...states,[market]:{instrument,snapshot,error,loading:false}}));
    try {
      const response = await fetchQuote(`/api/markets/${market}`, {signal:controller.signal});
      if (!response.ok) throw Error('Market unavailable');
      const {data:payload} = await response.json() as {data:MarketSnapshot};
      if (controller.signal.aborted) return;
      if (payload.instrument.symbol !== instrument.symbol || payload.instrument.market !== market) throw Error('Index mismatch');
      const snapshot = expandSnapshot(payload), record = recordFromSnapshot(snapshot);
      if (!(snapshot.freshness?.via==='database'?validSnapshot(snapshot,market,instrument.symbol,Date.now()):validRecord(record,market,instrument.symbol))) throw Error('Invalid snapshot');
      const ready = readSnapshot(record,Date.now(),snapshot.freshness?.via??'upstream',snapshot.freshness?.state==='stale');
      rememberSnapshot(ready,browserStorage());
      update(ready,null);
    } catch {
      if (!controller.signal.aborted) {
        const previous=current.current[market].snapshot, record=previous?recordFromSnapshot(previous):null;
        const backup=(previous?.freshness?.via==='database'&&validSnapshot(previous,market,instrument.symbol,Date.now())||validRecord(record,market,instrument.symbol))
          ? readSnapshot(record!,Date.now(),previous?.freshness?.via==='database'?'database':'memory',true)
          : restoreSnapshot(market,instrument.symbol,browserStorage());
        update(backup ? {...backup,sentiment:previous?.sentiment??backup.sentiment} : null,backup?null:'行情暂不可用');
      }
    } finally {
      if (controllers.current[market]===controller) delete controllers.current[market];
    }
  };
  const changeMarket=(market:Market,record=true,animate=pointerInput.current)=>{
    marketMotion.current=market!==shownMarket.current&&animate;
    if(market!==shownMarket.current){
      const height=mainRef.current?.querySelector('.calendar-rows')?.getBoundingClientRect().height;
      setLoadingCalendar(!current.current[market].snapshot&&height?{market,height}:null);
    }
    shownMarket.current=market;setActiveMarket(market);setHoveredDate(null);setNavigating(false);
    if(record){const url=new URL('/',location.href);url.searchParams.set('market',market);history.pushState(null,'',url);}
  };
  const navigation=useRef(changeMarket);navigation.current=changeMarket;
  useEffect(()=>{const restore=()=>navigation.current(new URL(location.href).searchParams.get('market')==='US'?'US':'CN',false);restore();window.addEventListener('popstate',restore);return()=>window.removeEventListener('popstate',restore);},[]);
  useEffect(() => {
    const store = browserStorage();
    removeStockStorage(store);
    for(const market of ["CN", "US"] as Market[]) {
      const initial = data.markets[market].snapshot ? expandSnapshot(data.markets[market].snapshot!) : null;
      if(initial) rememberSnapshot(initial,store);
      // Inactive markets are restored locally, never fetched speculatively.
      const backup = restoreSnapshot(market,data.markets[market].instrument.symbol,store);
      if(backup && (!initial || Date.parse(backup.freshness!.storedAt) > Date.parse(initial.freshness?.storedAt ?? initial.fetchedAt))) {
        const restored = { ...backup, sentiment: initial?.sentiment ?? backup.sentiment };
        setMarkets((states)=>({ ...states,[market]:{ ...states[market],snapshot:restored,error:null } }));

      }
    }
  }, []);
  useEffect(()=>{const market=shownMarket.current;if(Date.now()-(lastReads.current[market]??0)>=300_000)void load(market);},[activeMarket]);
  useEffect(() => {
    // Recover a transient empty SSR state once, without waiting a full minute.
    // A navigation read or a successful quote supersedes this timer.
    const recoveryTimers = ([shownMarket.current] as Market[]).flatMap((market) =>
      !data.markets[market].snapshot && data.markets[market].error!==null && data.markets[market].retryable === true
        ? [window.setTimeout(() => {
            const state = current.current[market];
            if (!state.snapshot && !state.loading && !controllers.current[market]) void load(market);
          }, 1500)] : [],
    );
    // Quote updates belong to scheduled backend jobs. A page/navigation read
    // still retrieves the prepared snapshot, but the browser never polls it.
    return () => {
      recoveryTimers.forEach(clearTimeout);
      Object.values(controllers.current).forEach((controller) =>
        controller.abort(),
      );
    };
  }, []);
  return (
    <>
      <StickyHeader className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="/" aria-label="trendbeak 首页">
            <img className="brand-wordmark brand-light" src="/trendbeak-wordmark.svg?v=13" alt="trendbeak" width="1196" height="230" /><img className="brand-wordmark brand-dark" src="/trendbeak-wordmark-dark.svg?v=13" alt="trendbeak" width="1196" height="230" />
          </a>
          <MarketSwitch market={activeMarket} onChange={(market,animate)=>changeMarket(market,true,animate)}/>
          <ThemeSwitch scheme={scheme} setScheme={setScheme} />
        </div>
      </StickyHeader>
      <main ref={mainRef} id="main-content" data-range-ready={rangeReady} data-market={activeMarket} data-selected-date={globalDate}>
        <h1 className="sr-only">每日市场信号</h1>
        <PanelPreferences><CollapsiblePanel panelKey="calendar" title="每日涨跌" className="annual-calendar" readout={globalDate ? <time className="global-selected-date" dateTime={globalDate} aria-live="polite">{displayDate(globalDate, true)}</time> : <span className="global-selected-date">—</span>}>
          <div className="calendar-rows" style={!markets[activeMarket].snapshot&&markets[activeMarket].loading&&loadingCalendar?.market===activeMarket?{minHeight:loadingCalendar.height}:undefined}>
            {[activeMarket].map((market) => {
              const snapshot = markets[market].snapshot;
              return <div className="calendar-row" data-calendar-market={market} key={market}>
                <span className="sr-only">{markets[market].instrument.name}每日涨跌</span>
                {snapshot && mounted ? <YearHeatmap key={market} colorScheme={scheme} snapshot={snapshot} days={alignedDays[market]} selectedDate={selectedDate ?? snapshot.asOf} onSelectDate={selectDate} onHoverDate={setHoveredDate} showMonths />
                  : snapshot || markets[market].loading ? <CalendarSkeleton /> : <p className="calendar-unavailable">—</p>}
              </div>;
            })}
          </div>
          {(calendarEnd||markets[activeMarket].loading) && <HeatLegend colorScheme={scheme} />}
        </CollapsiblePanel>
        <CollapsiblePanel panelKey="signals" title="市场信号" className={`market-signals${navigating ? " is-navigating" : ""}`} readout={<div className="trend-heading-readout" ref={setTrendReadoutTarget}/>}>
          <div className="analysis-grid">{[activeMarket].map((market) => {
            const snapshot = markets[market].snapshot;
            if (!snapshot) return markets[market].loading ? <SignalsSkeleton market={market} key={market} /> : <section className="analysis-unavailable" data-analysis-market={market} key={market} aria-label={`${market === "CN" ? "A 股" : "美股"}指标`}>—</section>;
            const date = selectedDate ?? snapshot.asOf;
            return <section className="market-analysis" data-analysis-market={market} key={market}>
              <div className="signals" data-date={date} aria-label={`${displayDate(date, true)}指标`}>
                <div className="analysis-heading"><h3>{market === "CN" ? "A 股" : "美股"}</h3></div>
                {mounted ? <><MarketTrend key={market+snapshot.instrument.symbol} snapshot={snapshot} benchmark={snapshot} bounds={bounds ?? {start:shiftDate(windowEnd ?? snapshot.asOf,-364),end:windowEnd ?? snapshot.asOf}} windowEnd={windowEnd ?? snapshot.asOf} selectedDate={date} hoveredDate={hoveredDate} range={range} visible={{mood:true,index:true}} readoutTarget={trendReadoutTarget} onHoverDate={setHoveredDate} onSelectDate={selectDate} dateSelected onClearDate={()=>setSelectedDate(null)} canSelectDate={selectable} />
                {bounds&&trendWindow&&<TrendRangeControl key={market+'-range'} bounds={bounds} value={trendWindow} benchmarks={visibleBenchmarks} onChange={chooseWindow} onDragging={setNavigating} />}
</> : <div className="signals-loading" aria-label="正在绘制市场信号"/>}
              </div>
            </section>;
          })}</div>
        </CollapsiblePanel>
        {activeMarket==='CN'&&markets.CN.snapshot?.chinaOverview?.valuations&&<IndexValuations rows={markets.CN.snapshot.chinaOverview.valuations.rows} date={globalDate}/>}
        {mounted&&activeMarket==='US'&&globalDate&&<USThemeValuations date={globalDate}/>}
        {data.opinions && <Opinions {...data.opinions}/>}
        </PanelPreferences>
      </main>
      <footer className="site-disclaimer">仅供学习用途，不作商业行为。</footer>
    </>
  );
}

export default function Document({ data }: { data: PageData }) {
  const serialized = JSON.stringify(data)
    .replaceAll("<", "\\u003c")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <meta charSet="UTF-8" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1.0, viewport-fit=cover"
        />
        <meta name="color-scheme" content="light dark"/>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
        <meta name="application-name" content="Trendbeak" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="Trendbeak" />
        <meta
          name="description"
          content="A 股与美股每日涨跌、市场信号与指数估值。"
        />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="trendbeak" />
        <meta property="og:title" content="每日市场信号 · trendbeak" />
        <meta
          property="og:description"
          content="A 股与美股每日涨跌、市场信号与指数估值。"
        />
        <meta property="og:url" content={data.requestUrl} />
        <meta property="og:image" content={new URL("/og.png?v=13", data.requestUrl).href} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="trendbeak · 每日市场信号" />
        <meta name="twitter:image" content={new URL("/og.png?v=13", data.requestUrl).href} />
        <link rel="canonical" href={data.requestUrl} />
        <link rel="manifest" href="/manifest.webmanifest?v=14" />
        <link rel="icon" href="/favicon.ico?v=13" sizes="any" />
        <link rel="icon" href="/favicon-16.png?v=13" type="image/png" sizes="16x16" />
        <link rel="icon" href="/favicon-32.png?v=13" type="image/png" sizes="32x32" />
        <link rel="icon" href="/favicon.svg?v=13" type="image/svg+xml" sizes="any" />
        <link
          rel="apple-touch-icon"
          href="/apple-touch-icon.png?v=13"
          sizes="180x180"
        />
        <link rel="stylesheet" href={`/static/client.css?v=${DATA_VERSION}`} />
        <title>每日市场信号 · trendbeak</title>
      </head>
      <body>
        <a className="skip-link" href="#main-content">
          跳至行情
        </a>
        <Dashboard data={data} />
        <script
          id="trendbeak-data"
          type="application/json"
          dangerouslySetInnerHTML={{ __html: serialized }}
        />
        <script type="module" src={`/static/client.js?v=${DATA_VERSION}`} />
      </body>
    </html>
  );
}
