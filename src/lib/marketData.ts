import type { Timeframe, TradingPair } from '../types';
import type { Candle, SmcMarker, SmcZone } from './smcEngine';

export type { Candle, SmcMarker, SmcZone };

export interface InstrumentSpec {
  symbol: TradingPair;
  name: string;
  yahooTicker: string;
  feedLabel: string;
  category: 'Metal' | 'Forex Major' | 'Forex Cross' | 'Index';
  decimals: number;
  pipSize: number;
  pipValuePerLotUsd: number;
  sessionHint: string;
}

export const INSTRUMENTS: Record<TradingPair, InstrumentSpec> = {
  XAUUSD: {
    symbol: 'XAUUSD',
    name: 'Gold Futures / USD (COMEX)',
    yahooTicker: 'GC=F',
    feedLabel: 'COMEX GC=F',
    category: 'Metal',
    decimals: 2,
    pipSize: 0.1,
    pipValuePerLotUsd: 10,
    sessionHint: 'London / NY Overlap',
  },
  EURUSD: {
    symbol: 'EURUSD',
    name: 'Euro / US Dollar',
    yahooTicker: 'EURUSD=X',
    feedLabel: 'CCY EURUSD=X',
    category: 'Forex Major',
    decimals: 5,
    pipSize: 0.0001,
    pipValuePerLotUsd: 10,
    sessionHint: 'London / NY',
  },
  GBPUSD: {
    symbol: 'GBPUSD',
    name: 'British Pound / US Dollar',
    yahooTicker: 'GBPUSD=X',
    feedLabel: 'CCY GBPUSD=X',
    category: 'Forex Major',
    decimals: 5,
    pipSize: 0.0001,
    pipValuePerLotUsd: 10,
    sessionHint: 'London Open',
  },
  USDJPY: {
    symbol: 'USDJPY',
    name: 'US Dollar / Japanese Yen',
    yahooTicker: 'JPY=X',
    feedLabel: 'CCY JPY=X',
    category: 'Forex Major',
    decimals: 3,
    pipSize: 0.01,
    pipValuePerLotUsd: 6.15,
    sessionHint: 'Asian / NY',
  },
  GBPJPY: {
    symbol: 'GBPJPY',
    name: 'British Pound / Japanese Yen',
    yahooTicker: 'GBPJPY=X',
    feedLabel: 'CCY GBPJPY=X',
    category: 'Forex Cross',
    decimals: 3,
    pipSize: 0.01,
    pipValuePerLotUsd: 6.15,
    sessionHint: 'London / Tokyo',
  },
  US30: {
    symbol: 'US30',
    name: 'Dow Jones Industrial Average',
    yahooTicker: '^DJI',
    feedLabel: 'Index ^DJI',
    category: 'Index',
    decimals: 1,
    pipSize: 1,
    pipValuePerLotUsd: 1,
    sessionHint: 'NY Cash Open',
  },
};

export const PAIR_LIST: TradingPair[] = ['XAUUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'GBPJPY', 'US30'];
export const TIMEFRAMES: Timeframe[] = ['5m', '15m', '30m', '1H', '4H', 'D1'];

export interface LiveMarketDataset {
  symbol: TradingPair;
  timeframe: Timeframe;
  feedLabel: string;
  exchangeName: string;
  candles: Candle[];
  zones: SmcZone[];
  markers: SmcMarker[];
  currentPrice: number;
  changePct: number;
  dayHigh: number;
  dayLow: number;
  atr: number;
  trend: 'Bullish' | 'Bearish' | 'Ranging';
  lastUpdatedIso: string;
  smcSummaryText: string;
  candlesSummaryText: string;
}

export function formatPrice(price: number, symbol?: string): string {
  const spec = symbol && symbol in INSTRUMENTS ? INSTRUMENTS[symbol as TradingPair] : undefined;
  const decimals = spec ? spec.decimals : price > 500 ? 2 : price > 50 ? 3 : 5;
  return price.toFixed(decimals);
}

export function calculatePositionSize(params: {
  symbol: string;
  accountBalance: number;
  riskPercent: number;
  entryPrice: number;
  stopLoss: number;
}): { lotSize: number; riskAmount: number; stopPips: number } {
  const spec =
    params.symbol in INSTRUMENTS
      ? INSTRUMENTS[params.symbol as TradingPair]
      : INSTRUMENTS.XAUUSD;

  const balance = Math.max(0, Number(params.accountBalance) || 0);
  const riskPct = Math.max(0, Number(params.riskPercent) || 0);
  const riskAmount = Number(((balance * riskPct) / 100).toFixed(2));
  const stopDist = Math.abs(params.entryPrice - params.stopLoss);
  const stopPips = spec.pipSize > 0 ? stopDist / spec.pipSize : 0;

  if (stopPips <= 0 || spec.pipValuePerLotUsd <= 0) {
    return { lotSize: 0.01, riskAmount, stopPips: 0 };
  }

  const rawLots = riskAmount / (stopPips * spec.pipValuePerLotUsd);
  const lotSize = Math.max(0.01, Math.min(100, Number(rawLots.toFixed(2))));

  return {
    lotSize,
    riskAmount,
    stopPips: Number(stopPips.toFixed(1)),
  };
}

export function formatSignalTime(iso?: string, fallbackLabel?: string): {
  timeText: string;
  dateTimeText: string;
  relative: string;
} {
  if (!iso) {
    return {
      timeText: fallbackLabel || '—',
      dateTimeText: fallbackLabel || '—',
      relative: '',
    };
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return {
      timeText: fallbackLabel || iso,
      dateTimeText: fallbackLabel || iso,
      relative: '',
    };
  }

  const timeText = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const dateTimeText = sameDay
    ? timeText
    : `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${timeText}`;

  const diffMs = Math.max(0, now.getTime() - date.getTime());
  const diffMin = Math.floor(diffMs / 60000);
  let relative = '';
  if (diffMin < 1) relative = 'just now';
  else if (diffMin < 60) relative = `${diffMin}m ago`;
  else if (diffMin < 1440) {
    const hrs = Math.floor(diffMin / 60);
    relative = `${hrs}h ago`;
  } else {
    const days = Math.floor(diffMin / 1440);
    relative = `${days}d ago`;
  }

  return { timeText, dateTimeText, relative };
}

