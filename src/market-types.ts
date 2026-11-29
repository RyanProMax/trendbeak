import type {ChinaOverview} from './lib/china-overview';
export type Market = "CN" | "US";
export type TrendRange = number;

export interface Instrument {
  symbol: string;
  code: string;
  name: string;
  market: Market;
  kind: "index";
}

export interface DailyBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
}

export interface Signal {
  id: "sentiment" | "rsi" | "trend" | "volume" | "range";
  name: string;
  period: string;
  value: number | null;
  previous: number | null;
  min: number;
  max: number;
  unit: string;
  digits: number;
  labels: [string, string, string];
  explanation: string;
  unavailable: string | null;
  source?: { name: string; url: string };
  note?: string;
  previousLabel?: string;
}

export type TechnicalValues = Record<
  "rsi" | "trend" | "volume" | "range",
  number | null
>;
export type RadarMetricId = "ema" | "volatility" | "activity";
export interface RadarMetric {
  value: number | null;
  score: number | null;
  asOf: string;
  samples: number;
}
export interface RadarReadings {
  version: 1;
  ema: RadarMetric & { strength?: number | null };
  volatility: RadarMetric;
  activity: RadarMetric;
  bollinger?: { position: number | null; middleChange: number | null; widthChange: number | null };
}
export interface HistoricalReading {
  price: number;
  change: number | null;
  radar?: RadarReadings;
  values: TechnicalValues;
  previous: TechnicalValues;
  range: { low: number; high: number } | null;
}
export interface SentimentObservation {
  date: string; value: number; previous: number | null;
  observedAt?: string;
  dateKind?: "utc-date" | "market-time";
  source?: { name: string; url: string };
}
export interface SentimentData {
  historySeed?: { sha256: string; source: { name: string; url: string }; through: string; generatedAt: string };
  source: { name: string; url: string };
  description: string;
  observations: SentimentObservation[];
  reportedObservations?: (SentimentObservation & { source: { name: string; url: string } })[];
  error?: string;
  historyUnavailable?: string;
}

export interface CalendarDay {
  date: string;
  change: number | null;
  status: "trading" | "closed" | "missing";
}

export interface MarketSnapshot {
  chinaOverview?: ChinaOverview;
  usOverview?: import('./lib/us-overview').USOverview;
  /** Compact transport: expanded only in the browser or a controlled offline rebuild. */
  bars?: DailyBar[];
  technicalSource?: "trendbeak_technical_v1";
  freshness?: { state: "fresh" | "stale"; storedAt: string; ageSeconds: number; freshTtlSeconds: number; maxAgeSeconds: number; via: "upstream" | "memory" | "edge" | "browser" | "database" };
  instrument: Instrument;
  asOf: string;
  fetchedAt: string;
  session: "trading" | "closed";
  price: number;
  change: number | null;
  currency: string;
  days: CalendarDay[];
  signals: Signal[];
  history: Record<string, HistoricalReading>;
  sentiment?: SentimentData;
  source: { name: string; url: string };
}

export interface MarketState {
  retryable?: boolean;
  instrument: Instrument;
  snapshot: MarketSnapshot | null;
  error: string | null;
}

export interface PageData {
  opinions?: import("./pages/Opinions").OpinionReport;
  markets: Record<Market, MarketState>;
  requestUrl: string;
}

export const BENCHMARKS: Record<Market, Instrument> = {
  CN: {
    symbol: "000300.SS",
    code: "000300",
    name: "沪深 300",
    market: "CN",
    kind: "index",
  },
  US: {
    symbol: "^IXIC",
    code: "IXIC",
    name: "纳斯达克综合指数",
    market: "US",
    kind: "index",
  },
};

/** Supported US benchmark indexes. */
export const US_BENCHMARK_SYMBOLS = ["^IXIC", "^GSPC"] as const;
export function isUSBenchmark(symbol: string): boolean { return US_BENCHMARK_SYMBOLS.some(value => value === symbol); }
export function isBenchmark(market: Market, symbol: string): boolean {
  return market === 'CN' ? symbol === BENCHMARKS.CN.symbol : market === 'US' && isUSBenchmark(symbol);
}
