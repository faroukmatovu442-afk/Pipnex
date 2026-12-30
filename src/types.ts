import type { Timestamp } from 'firebase/firestore';

export type TradingPair = 'XAUUSD' | 'EURUSD' | 'GBPUSD' | 'USDJPY' | 'GBPJPY' | 'US30';
export type Timeframe = '5m' | '15m' | '30m' | '1H' | '4H' | 'D1';
export type TradeBias = 'LONG' | 'SHORT' | 'WAIT';
export type SetupGrade = 'A+' | 'A' | 'B' | 'C';
export type PlanSource = 'market_brain' | 'trade_lens' | 'manual';
export type PlanStatus = 'draft' | 'active' | 'hit_tp1' | 'hit_tp2' | 'stopped' | 'cancelled';
export type StrategyStatus = 'active' | 'paused';
export type OrderStatus = 'queued' | 'exported' | 'executed' | 'closed' | 'cancelled';
export type TradingSession = 'London' | 'New York' | 'Asian' | 'Overlap';
export type AccountCurrency = 'USD' | 'EUR' | 'GBP' | 'JPY' | 'UGX';

export type NavTab = 'terminal' | 'signals' | 'lens' | 'mt5' | 'journal' | 'macro' | 'settings';

export interface AnalyzedTradePlan {
  symbol: string;
  timeframe: string;
  bias: TradeBias;
  confidence: number;
  grade: SetupGrade;
  entryPrice: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  takeProfit3?: number;
  riskReward: number;
  marketStructure: string;
  orderBlockZone: string;
  liquiditySweep: string;
  fvgZone?: string;
  rationale: string;
  invalidation: string;
  catalysts?: string[];
  sentAt?: string;
}

export interface SignalZoneItem extends AnalyzedTradePlan {
  id: string;
  session: TradingSession;
  orderStyle: 'LIMIT' | 'MARKET' | 'STOP';
  sourceKind: 'live_smc' | 'ai_scan';
  updatedLabel: string;
  feedLabel?: string;
  currentPrice?: number;
  changePct?: number;
  smcContext?: string;
}

export interface TradePlanDoc {
  id: string;
  ownerId: string;
  symbol: string;
  timeframe: string;
  source: PlanSource;
  bias: TradeBias;
  confidence: number;
  grade: SetupGrade;
  entryPrice: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  riskReward: number;
  marketStructure: string;
  orderBlockZone: string;
  liquiditySweep: string;
  fvgZone?: string;
  rationale: string;
  invalidation: string;
  lotSize?: number;
  riskAmount?: number;
  status: PlanStatus;
  notes?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface BotStrategyDoc {
  id: string;
  ownerId: string;
  name: string;
  symbol: string;
  timeframe: string;
  riskPercent: number;
  maxDailyDrawdown: number;
  minConfidence: number;
  maxOpenPositions: number;
  breakEvenAtTp1: boolean;
  sessions: TradingSession[];
  status: StrategyStatus;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Mt5OrderDoc {
  id: string;
  ownerId: string;
  planId: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'LIMIT' | 'STOP';
  entryPrice: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  lotSize: number;
  riskPercent: number;
  magicNumber: number;
  status: OrderStatus;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface WatchlistItemDoc {
  id: string;
  ownerId: string;
  symbol: string;
  alertPrice?: number;
  alertDirection: 'ABOVE' | 'BELOW' | 'NONE';
  notes?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface UserProfileDoc {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  accountBalance: number;
  accountCurrency: AccountCurrency;
  defaultRiskPercent: number;
  preferredSession: 'London' | 'New York' | 'Asian' | 'All Sessions';
  brokerSuffix?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface MacroSource {
  url: string;
  title?: string;
}

export interface MacroBriefResponse {
  brief: string;
  sources: MacroSource[];
  generatedAt: string;
}
