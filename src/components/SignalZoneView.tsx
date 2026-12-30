import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BookmarkPlus,
  Check,
  Clock,
  LineChart,
  Minus,
  RefreshCw,
  Send,
} from 'lucide-react';
import type {
  AnalyzedTradePlan,
  SignalZoneItem,
  TradingPair,
} from '../types';
import {
  calculatePositionSize,
  formatPrice,
  formatSignalTime,
  INSTRUMENTS,
} from '../lib/marketData';

interface SignalZoneViewProps {
  signals: SignalZoneItem[];
  loading: boolean;
  loadError: string | null;
  scanning: boolean;
  scanError: string | null;
  lastScannedAt: string | null;
  accountBalance: number;
  defaultRiskPercent: number;
  accountCurrency: string;
  onRetryLoad: () => Promise<void>;
  onScanPulse: () => Promise<void>;
  onInspectOnChart: (signal: SignalZoneItem) => void;
  onSaveSignal: (plan: AnalyzedTradePlan, lotSize: number, riskAmount: number) => Promise<void>;
  onQueueSignal: (
    plan: AnalyzedTradePlan,
    lotSize: number,
    riskAmount: number,
    riskPct: number
  ) => Promise<void>;
}

function RiskRewardBar({ signal }: { signal: SignalZoneItem }) {
  const minVal = Math.min(signal.stopLoss, signal.entryPrice, signal.takeProfit1, signal.takeProfit2);
  const maxVal = Math.max(signal.stopLoss, signal.entryPrice, signal.takeProfit1, signal.takeProfit2);
  const span = maxVal - minVal || 1;
  const pct = (v: number) => Math.max(0, Math.min(100, ((v - minVal) / span) * 100));

  const slPct = pct(signal.stopLoss);
  const entryPct = pct(signal.entryPrice);
  const tp2Pct = pct(signal.takeProfit2);

  const riskLeft = Math.min(slPct, entryPct);
  const riskWidth = Math.abs(entryPct - slPct);
  const rewLeft = Math.min(entryPct, tp2Pct);
  const rewWidth = Math.abs(tp2Pct - entryPct);

  return (
    <div className="space-y-1.5">
      <div className="relative h-2 w-full rounded-full bg-[#18202E] overflow-hidden">
        <div
          className="absolute top-0 bottom-0 bg-red-500/45"
          style={{ left: `${riskLeft}%`, width: `${Math.max(2, riskWidth)}%` }}
        />
        <div
          className="absolute top-0 bottom-0 bg-emerald-500/50"
          style={{ left: `${rewLeft}%`, width: `${Math.max(2, rewWidth)}%` }}
        />
        <div
          className="absolute top-[-2px] bottom-[-2px] w-[2px] bg-[#D4A843]"
          style={{ left: `calc(${entryPct}% - 1px)` }}
        />
      </div>
      <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500">
        <span>{signal.bias === 'SHORT' ? `TP2 ${formatPrice(signal.takeProfit2, signal.symbol)}` : `SL ${formatPrice(signal.stopLoss, signal.symbol)}`}</span>
        <span className="text-[#D4A843]">Entry {formatPrice(signal.entryPrice, signal.symbol)}</span>
        <span>{signal.bias === 'SHORT' ? `SL ${formatPrice(signal.stopLoss, signal.symbol)}` : `TP2 ${formatPrice(signal.takeProfit2, signal.symbol)}`}</span>
      </div>
    </div>
  );
}

export function SignalZoneView({
  signals,
  loading,
  loadError,
  scanning,
  scanError,
  lastScannedAt,
  accountBalance,
  defaultRiskPercent,
  accountCurrency,
  onRetryLoad,
  onScanPulse,
  onInspectOnChart,
  onSaveSignal,
  onQueueSignal,
}: SignalZoneViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'gold' | 'majors' | 'crosses'>('all');
  const [biasFilter, setBiasFilter] = useState<'ALL' | 'LONG' | 'SHORT' | 'WAIT'>('ALL');
  const [minConf, setMinConf] = useState<number>(0);
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [queuedIds, setQueuedIds] = useState<Record<string, boolean>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const sortedSignals = useMemo(
    () => [...signals].sort((a, b) => b.confidence - a.confidence),
    [signals]
  );

  const signalOfTheDay = sortedSignals[0] ?? null;

  const filtered = useMemo(() => {
    return sortedSignals.filter((s) => {
      const spec = s.symbol in INSTRUMENTS ? INSTRUMENTS[s.symbol as TradingPair] : undefined;
      if (categoryFilter === 'gold' && spec && spec.category !== 'Metal' && spec.category !== 'Index') {
        return false;
      }
      if (categoryFilter === 'majors' && spec && spec.category !== 'Forex Major') return false;
      if (categoryFilter === 'crosses' && spec && spec.category !== 'Forex Cross') return false;
      if (biasFilter !== 'ALL' && s.bias !== biasFilter) return false;
      if (s.confidence < minConf) return false;
      return true;
    });
  }, [sortedSignals, categoryFilter, biasFilter, minConf]);

  const handleSave = async (sig: SignalZoneItem) => {
    const sizing = calculatePositionSize({
      symbol: sig.symbol,
      accountBalance,
      riskPercent: defaultRiskPercent,
      entryPrice: sig.entryPrice,
      stopLoss: sig.stopLoss,
    });
    setBusyKey(`save_${sig.id}`);
    try {
      await onSaveSignal(sig, sizing.lotSize, sizing.riskAmount);
      setSavedIds((prev) => ({ ...prev, [sig.id]: true }));
    } finally {
      setBusyKey(null);
    }
  };

  const handleQueue = async (sig: SignalZoneItem) => {
    const sizing = calculatePositionSize({
      symbol: sig.symbol,
      accountBalance,
      riskPercent: defaultRiskPercent,
      entryPrice: sig.entryPrice,
      stopLoss: sig.stopLoss,
    });
    setBusyKey(`queue_${sig.id}`);
    try {
      await onQueueSignal(sig, sizing.lotSize, sizing.riskAmount, defaultRiskPercent);
      setQueuedIds((prev) => ({ ...prev, [sig.id]: true }));
    } finally {
      setBusyKey(null);
    }
  };

  const renderDirectionLabel = (sig: SignalZoneItem) => {
    if (sig.bias === 'LONG') return `BUY ${sig.orderStyle}`;
    if (sig.bias === 'SHORT') return `SELL ${sig.orderStyle}`;
    return 'WAIT';
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-white">Signal Zone</h2>
          <p className="mt-1 text-sm text-slate-400">
            Signal of the Day and multi-pair Pulse setups scored from SMC order blocks, sweeps, and fair value gaps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {lastScannedAt && (
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Scanned{' '}
              {new Date(lastScannedAt).toLocaleTimeString('en-US', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={onRetryLoad}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#11161F] border border-[#222A38] text-slate-200 hover:border-[#D4A843]/60 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Refreshing...' : 'Refresh Feed'}
          </button>
          <button
            type="button"
            disabled={scanning || loading || signals.length === 0}
            onClick={onScanPulse}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4A843] text-[#0B0E14] hover:bg-[#E0B857] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            {scanning ? 'Scanning Pairs...' : 'Run Pulse Scan'}
          </button>
        </div>
      </div>

      {scanError && (
        <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
          {scanError}
        </div>
      )}

      {loadError && signals.length === 0 && !loading && (
        <div className="bg-[#11161F] border border-red-500/30 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-xs text-red-300">{loadError}</div>
          <button
            type="button"
            onClick={onRetryLoad}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1A2230] border border-[#2B3548] text-slate-100 hover:border-[#D4A843]/60 cursor-pointer whitespace-nowrap shrink-0"
          >
            Retry Feed
          </button>
        </div>
      )}

      {loading && signals.length === 0 && (
        <div className="space-y-5">
          <div className="bg-[#11161F] border border-[#222A38] rounded-xl p-6 space-y-4">
            <div className="h-4 w-48 bg-[#1B2331] rounded animate-pulse" />
            <div className="h-7 w-64 bg-[#1B2331] rounded animate-pulse" />
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-12 bg-[#1B2331] rounded animate-pulse" />
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="bg-[#11161F] border border-[#222A38] rounded-xl p-5 h-56 animate-pulse" />
            ))}
          </div>
        </div>
      )}

      {/* Signal of the Day Spotlight */}
      {signalOfTheDay && (() => {
        const s = signalOfTheDay;
        const sizing = calculatePositionSize({
          symbol: s.symbol,
          accountBalance,
          riskPercent: defaultRiskPercent,
          entryPrice: s.entryPrice,
          stopLoss: s.stopLoss,
        });
        const isLong = s.bias === 'LONG';
        const isShort = s.bias === 'SHORT';

        return (
          <section className="bg-[#11161F] border border-[#2A3346] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#222A38] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs text-[#D4A843] font-medium">
                  Signal of the Day · {s.session} Session · Grade {s.grade}
                  {s.feedLabel ? ` · ${s.feedLabel}` : ''}
                </div>
                <div className="mt-1 flex flex-wrap items-baseline gap-3">
                  <h3 className="text-2xl font-semibold tracking-tight text-white">
                    {s.symbol} <span className="text-slate-500 font-normal text-lg">{s.timeframe}</span>
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1 text-sm font-mono font-semibold ${
                      isLong ? 'text-emerald-400' : isShort ? 'text-red-400' : 'text-amber-300'
                    }`}
                  >
                    {isLong ? (
                      <ArrowUpRight className="w-4 h-4" />
                    ) : isShort ? (
                      <ArrowDownRight className="w-4 h-4" />
                    ) : (
                      <Minus className="w-4 h-4" />
                    )}
                    {renderDirectionLabel(s)}
                  </span>
                  {typeof s.currentPrice === 'number' && s.currentPrice > 0 && (
                    <span className="text-xs font-mono tabular-nums text-slate-400">
                      Spot {formatPrice(s.currentPrice, s.symbol)}
                      {typeof s.changePct === 'number' && (
                        <span className={`ml-1.5 ${s.changePct >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {s.changePct >= 0 ? '+' : ''}
                          {s.changePct.toFixed(2)}%
                        </span>
                      )}
                    </span>
                  )}
                </div>
              </div>

              <div className="sm:text-right shrink-0 space-y-1">
                <div className="text-[11px] text-slate-400">
                  {s.sourceKind === 'ai_scan' ? 'AI-Refined Confluence' : 'Live SMC Confluence'}
                </div>
                <div className="text-3xl font-mono font-semibold tabular-nums text-white">
                  {Math.round(s.confidence)}%
                </div>
                {(() => {
                  const t = formatSignalTime(s.sentAt || s.updatedLabel, s.updatedLabel);
                  return (
                    <div className="inline-flex items-center sm:justify-end gap-1.5 text-[11px] font-mono tabular-nums text-slate-400">
                      <Clock className="w-3 h-3 text-[#D4A843]" />
                      <span>Sent {t.dateTimeText}</span>
                      {t.relative && <span className="text-slate-500">({t.relative})</span>}
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="p-6 space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-xs">
                <div>
                  <div className="text-slate-400">Entry</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums text-[#D4A843] text-sm">
                    {formatPrice(s.entryPrice, s.symbol)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Stop Loss</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums text-red-400 text-sm">
                    {formatPrice(s.stopLoss, s.symbol)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Take Profit 1</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums text-emerald-400 text-sm">
                    {formatPrice(s.takeProfit1, s.symbol)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Take Profit 2</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums text-emerald-400 text-sm">
                    {formatPrice(s.takeProfit2, s.symbol)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Risk / Reward</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums text-white text-sm">
                    1 : {Number(s.riskReward || 0).toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Suggested Lots</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums text-slate-200 text-sm">
                    {sizing.lotSize.toFixed(2)}{' '}
                    <span className="text-[11px] text-slate-500 font-normal">
                      ({defaultRiskPercent}% {accountCurrency})
                    </span>
                  </div>
                </div>
              </div>

              <RiskRewardBar signal={s} />

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2 border-t border-[#1D2432] text-xs">
                <div>
                  <div className="text-slate-500">Order Block &amp; Sweep</div>
                  <div className="mt-0.5 text-slate-200">
                    {s.orderBlockZone} · {s.liquiditySweep}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Structure Thesis</div>
                  <div className="mt-0.5 text-slate-300 leading-relaxed">{s.rationale}</div>
                </div>
                <div>
                  <div className="text-slate-500">Invalidation</div>
                  <div className="mt-0.5 text-amber-300/90 leading-relaxed">{s.invalidation}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => onInspectOnChart(s)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1A2230] border border-[#2B3548] text-slate-100 hover:border-[#D4A843]/60 cursor-pointer whitespace-nowrap"
                >
                  <LineChart className="w-3.5 h-3.5 text-[#D4A843]" />
                  Load on Chart
                </button>
                <button
                  type="button"
                  disabled={busyKey === `save_${s.id}` || savedIds[s.id]}
                  onClick={() => handleSave(s)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1A2230] border border-[#2B3548] text-slate-100 hover:border-[#D4A843]/60 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {savedIds[s.id] ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <BookmarkPlus className="w-3.5 h-3.5" />
                  )}
                  {savedIds[s.id] ? 'Saved' : busyKey === `save_${s.id}` ? 'Saving...' : 'Save Setup'}
                </button>
                {s.bias !== 'WAIT' && (
                  <button
                    type="button"
                    disabled={busyKey === `queue_${s.id}` || queuedIds[s.id]}
                    onClick={() => handleQueue(s)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4A843] text-[#0B0E14] hover:bg-[#E0B857] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    {queuedIds[s.id] ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    {queuedIds[s.id] ? 'Queued for MT5' : busyKey === `queue_${s.id}` ? 'Queuing...' : 'Queue for MT5'}
                  </button>
                )}
              </div>
            </div>
          </section>
        );
      })()}

      {/* Filters & View Toggle */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#11161F] border border-[#222A38] rounded-lg">
            {(
              [
                ['all', 'All Markets'],
                ['gold', 'Gold & Index'],
                ['majors', 'Majors'],
                ['crosses', 'Crosses'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setCategoryFilter(val)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  categoryFilter === val
                    ? 'bg-[#1D2533] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#11161F] border border-[#222A38] rounded-lg">
            {(['ALL', 'LONG', 'SHORT', 'WAIT'] as const).map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() => setBiasFilter(dir)}
                className={`px-2.5 py-1.5 text-xs font-mono rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  biasFilter === dir
                    ? 'bg-[#1D2533] text-[#D4A843]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {dir}
              </button>
            ))}
          </div>

          <select
            value={minConf}
            onChange={(e) => setMinConf(Number(e.target.value))}
            aria-label="Minimum confidence"
            className="bg-[#11161F] border border-[#222A38] rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-[#D4A843]"
          >
            <option value={0}>Any confidence</option>
            <option value={70}>70%+ confidence</option>
            <option value={80}>80%+ confidence</option>
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#11161F] border border-[#222A38] rounded-lg self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              viewMode === 'cards' ? 'bg-[#1D2533] text-white' : 'text-slate-400'
            }`}
          >
            Cards
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              viewMode === 'table' ? 'bg-[#1D2533] text-white' : 'text-slate-400'
            }`}
          >
            Tape
          </button>
        </div>
      </div>

      {/* Pulse Signals Content */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="font-medium text-slate-300">Pulse Signals</span>
          <span className="font-mono tabular-nums">
            {filtered.length} setups ·{' '}
            {signals[0]?.sourceKind === 'ai_scan'
              ? 'Refined via Gemini SMC scan on live exchange OHLC'
              : 'Computed from live exchange OHLC & SMC structure'}
          </span>
        </div>

        {loading && signals.length === 0 ? null : filtered.length === 0 ? (
          <div className="bg-[#11161F] border border-[#222A38] rounded-xl p-10 text-center text-xs text-slate-400">
            {signals.length === 0
              ? 'No live market signals loaded yet. Click Refresh Feed to pull exchange data.'
              : 'No setups match your current filters. Clear a filter or run a fresh Pulse Scan.'}
          </div>
        ) : viewMode === 'cards' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filtered.map((sig) => {
              const isLong = sig.bias === 'LONG';
              const isShort = sig.bias === 'SHORT';
              const sizing = calculatePositionSize({
                symbol: sig.symbol,
                accountBalance,
                riskPercent: defaultRiskPercent,
                entryPrice: sig.entryPrice,
                stopLoss: sig.stopLoss,
              });

              return (
                <article
                  key={sig.id}
                  className="bg-[#11161F] border border-[#222A38] rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-[#2F3A4E] transition-colors"
                >
                  <div className="space-y-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-[11px] text-slate-400">
                          {sig.timeframe} · {sig.session} · Grade {sig.grade}
                          {sig.feedLabel ? ` · ${sig.feedLabel}` : ''}
                        </div>
                        <div className="mt-0.5 flex items-baseline gap-2">
                          <h4 className="text-base font-semibold text-white">{sig.symbol}</h4>
                          {typeof sig.changePct === 'number' && (
                            <span
                              className={`text-[11px] font-mono tabular-nums ${
                                sig.changePct >= 0 ? 'text-emerald-400' : 'text-red-400'
                              }`}
                            >
                              {sig.changePct >= 0 ? '+' : ''}
                              {sig.changePct.toFixed(2)}%
                            </span>
                          )}
                        </div>
                        <div
                          className={`mt-1 text-xs font-mono font-semibold ${
                            isLong ? 'text-emerald-400' : isShort ? 'text-red-400' : 'text-amber-300'
                          }`}
                        >
                          {renderDirectionLabel(sig)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[10px] text-slate-500">Confidence</div>
                        <div className="text-lg font-mono font-semibold tabular-nums text-white">
                          {Math.round(sig.confidence)}%
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-slate-400">
                          1:{Number(sig.riskReward || 0).toFixed(2)} R:R
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-[#1D2432] text-xs font-mono tabular-nums">
                      <div>
                        <div className="font-sans text-[10px] text-slate-500">Entry</div>
                        <div className="text-[#D4A843]">{formatPrice(sig.entryPrice, sig.symbol)}</div>
                      </div>
                      <div>
                        <div className="font-sans text-[10px] text-slate-500">Stop Loss</div>
                        <div className="text-red-400">{formatPrice(sig.stopLoss, sig.symbol)}</div>
                      </div>
                      <div>
                        <div className="font-sans text-[10px] text-slate-500">Target 2</div>
                        <div className="text-emerald-400">{formatPrice(sig.takeProfit2, sig.symbol)}</div>
                      </div>
                    </div>

                    <RiskRewardBar signal={sig} />

                    <div className="space-y-1 text-[11px] text-slate-400 leading-relaxed">
                      <div className="text-slate-300 font-medium">{sig.marketStructure}</div>
                      <div>{sig.orderBlockZone}</div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <span>
                          Lots at {defaultRiskPercent}%:{' '}
                          <span className="font-mono text-slate-200">{sizing.lotSize.toFixed(2)}</span>{' '}
                          ({sizing.stopPips} pips SL)
                        </span>
                        {(() => {
                          const t = formatSignalTime(sig.sentAt || sig.updatedLabel, sig.updatedLabel);
                          return (
                            <span
                              className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-300"
                              title={`Signal sent at ${t.dateTimeText}${t.relative ? ` (${t.relative})` : ''}`}
                            >
                              <Clock className="w-3 h-3 text-[#D4A843]" />
                              <span>{t.dateTimeText}</span>
                              {t.relative && <span className="text-slate-500">· {t.relative}</span>}
                            </span>
                          );
                        })()}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-[#1D2432]">
                    <button
                      type="button"
                      onClick={() => onInspectOnChart(sig)}
                      className="flex-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#161C28] border border-[#222A38] text-slate-200 hover:border-[#D4A843]/60 cursor-pointer whitespace-nowrap"
                    >
                      Chart
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === `save_${sig.id}` || savedIds[sig.id]}
                      onClick={() => handleSave(sig)}
                      className="flex-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#161C28] border border-[#222A38] text-slate-200 hover:border-[#D4A843]/60 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      {savedIds[sig.id] ? 'Saved' : 'Save'}
                    </button>
                    {sig.bias !== 'WAIT' && (
                      <button
                        type="button"
                        disabled={busyKey === `queue_${sig.id}` || queuedIds[sig.id]}
                        onClick={() => handleQueue(sig)}
                        className="flex-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#D4A843] text-[#0B0E14] hover:bg-[#E0B857] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                      >
                        {queuedIds[sig.id] ? 'Queued' : 'MT5'}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="bg-[#11161F] border border-[#222A38] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#222A38] text-left text-slate-400">
                    <th className="px-4 py-2.5 font-medium">Pair</th>
                    <th className="px-4 py-2.5 font-medium">Signal</th>
                    <th className="px-4 py-2.5 font-medium text-right">Entry</th>
                    <th className="px-4 py-2.5 font-medium text-right">SL</th>
                    <th className="px-4 py-2.5 font-medium text-right">TP1</th>
                    <th className="px-4 py-2.5 font-medium text-right">TP2</th>
                    <th className="px-4 py-2.5 font-medium text-right">Conf.</th>
                    <th className="px-4 py-2.5 font-medium text-right">Sent</th>
                    <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D2432] font-mono tabular-nums">
                  {filtered.map((sig) => {
                    const t = formatSignalTime(sig.sentAt || sig.updatedLabel, sig.updatedLabel);
                    return (
                    <tr key={sig.id} className="hover:bg-[#161C28]/40">
                      <td className="px-4 py-3 font-sans">
                        <div className="font-semibold text-white">{sig.symbol}</div>
                        <div className="text-[11px] text-slate-500">
                          {sig.timeframe} · {sig.session}
                        </div>
                      </td>
                      <td
                        className={`px-4 py-3 font-semibold ${
                          sig.bias === 'LONG'
                            ? 'text-emerald-400'
                            : sig.bias === 'SHORT'
                            ? 'text-red-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {renderDirectionLabel(sig)}
                      </td>
                      <td className="px-4 py-3 text-right text-[#D4A843]">
                        {formatPrice(sig.entryPrice, sig.symbol)}
                      </td>
                      <td className="px-4 py-3 text-right text-red-400">
                        {formatPrice(sig.stopLoss, sig.symbol)}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-400">
                        {formatPrice(sig.takeProfit1, sig.symbol)}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-400">
                        {formatPrice(sig.takeProfit2, sig.symbol)}
                      </td>
                      <td className="px-4 py-3 text-right text-white">
                        {Math.round(sig.confidence)}%
                      </td>
                      <td className="px-4 py-3 text-right text-slate-400 whitespace-nowrap">
                        {t.dateTimeText}
                      </td>
                      <td className="px-4 py-3 text-right font-sans whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onInspectOnChart(sig)}
                            className="text-slate-300 hover:text-white cursor-pointer"
                          >
                            Chart
                          </button>
                          <button
                            type="button"
                            disabled={queuedIds[sig.id]}
                            onClick={() => handleQueue(sig)}
                            className="text-[#D4A843] hover:text-[#E0B857] disabled:opacity-50 cursor-pointer"
                          >
                            {queuedIds[sig.id] ? 'Queued' : 'Queue'}
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

