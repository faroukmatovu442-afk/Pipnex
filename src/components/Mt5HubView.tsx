import { useMemo, useState } from 'react';
import { Copy, Check, Download, Plus, Trash2, Pause, Play } from 'lucide-react';
import type {
  BotStrategyDoc,
  Mt5OrderDoc,
  OrderStatus,
  Timeframe,
  TradingPair,
  TradingSession,
} from '../types';
import { formatPrice, PAIR_LIST, TIMEFRAMES } from '../lib/marketData';
import { buildMql5BridgeCode, buildMt5OrdersJson, downloadTextFile } from '../lib/mql5Template';
import { AuthPrompt } from './AuthPrompt';

const ALL_SESSIONS: TradingSession[] = ['London', 'New York', 'Asian', 'Overlap'];

interface Mt5HubViewProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  brokerSuffix: string;
  strategies: BotStrategyDoc[];
  orders: Mt5OrderDoc[];
  onCreateStrategy: (input: {
    name: string;
    symbol: TradingPair;
    timeframe: Timeframe;
    riskPercent: number;
    maxDailyDrawdown: number;
    minConfidence: number;
    maxOpenPositions: number;
    breakEvenAtTp1: boolean;
    sessions: TradingSession[];
  }) => Promise<void>;
  onToggleStrategy: (strategy: BotStrategyDoc) => Promise<void>;
  onDeleteStrategy: (id: string) => Promise<void>;
  onUpdateOrderStatus: (order: Mt5OrderDoc, next: OrderStatus) => Promise<void>;
  onDeleteOrder: (id: string) => Promise<void>;
}

export function Mt5HubView({
  isAuthenticated,
  onSignIn,
  brokerSuffix,
  strategies,
  orders,
  onCreateStrategy,
  onToggleStrategy,
  onDeleteStrategy,
  onUpdateOrderStatus,
  onDeleteOrder,
}: Mt5HubViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('London Gold Sweep');
  const [symbol, setSymbol] = useState<TradingPair>('XAUUSD');
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [riskPercent, setRiskPercent] = useState('1.0');
  const [maxDD, setMaxDD] = useState('3.0');
  const [minConf, setMinConf] = useState('72');
  const [maxPos, setMaxPos] = useState('2');
  const [breakEven, setBreakEven] = useState(true);
  const [sessions, setSessions] = useState<TradingSession[]>(['London', 'New York']);
  const [creating, setCreating] = useState(false);
  const [copiedEa, setCopiedEa] = useState(false);
  const [eaSymbol, setEaSymbol] = useState<TradingPair>('XAUUSD');

  const mql5Code = useMemo(
    () =>
      buildMql5BridgeCode({
        symbol: eaSymbol,
        brokerSuffix,
        riskPercent: Number(riskPercent) || 1,
        maxDailyDrawdown: Number(maxDD) || 3,
        breakEvenAtTp1: breakEven,
        magicNumber: 202612,
      }),
    [eaSymbol, brokerSuffix, riskPercent, maxDD, breakEven]
  );

  const toggleSession = (s: TradingSession) => {
    setSessions((prev) => {
      if (prev.includes(s)) {
        return prev.length > 1 ? prev.filter((item) => item !== s) : prev;
      }
      return [...prev, s].slice(0, 4);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !sessions.length) return;
    setCreating(true);
    try {
      await onCreateStrategy({
        name: name.trim().slice(0, 80),
        symbol,
        timeframe,
        riskPercent: Math.max(0.1, Math.min(10, Number(riskPercent) || 1)),
        maxDailyDrawdown: Math.max(0.5, Math.min(25, Number(maxDD) || 3)),
        minConfidence: Math.max(40, Math.min(99, Number(minConf) || 70)),
        maxOpenPositions: Math.max(1, Math.min(20, Math.round(Number(maxPos) || 2))),
        breakEvenAtTp1: breakEven,
        sessions,
      });
      setShowForm(false);
    } finally {
      setCreating(false);
    }
  };

  const handleCopyEa = async () => {
    await navigator.clipboard.writeText(mql5Code);
    setCopiedEa(true);
    setTimeout(() => setCopiedEa(false), 1800);
  };

  const handleExportJson = () => {
    const content = buildMt5OrdersJson(orders, brokerSuffix);
    downloadTextFile('pipnex-mt5-orders.json', content, 'application/json');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-white">MT5 Bot &amp; Execution Hub</h2>
          <p className="mt-1 text-sm text-slate-400">
            Configure automated risk rules, queue approved setups, and export ready-to-compile MQL5 bridge files.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={!orders.length}
            onClick={handleExportJson}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#161C28] border border-[#222A38] text-slate-200 hover:border-[#D4A843]/60 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Orders JSON
          </button>
          <button
            type="button"
            onClick={() => (isAuthenticated ? setShowForm((v) => !v) : onSignIn())}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4A843] text-[#0B0E14] hover:bg-[#E0B857] cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Strategy
          </button>
        </div>
      </div>

      {!isAuthenticated && (
        <AuthPrompt
          message="Sign in with Google to save MT5 bot strategies and maintain your personal order queue across devices."
          onSignIn={onSignIn}
        />
      )}

      {/* Strategy creation drawer */}
      {showForm && isAuthenticated && (
        <form
          onSubmit={handleSubmit}
          className="bg-[#11161F] border border-[#222A38] rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Create Strategy Profile</h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <label className="block sm:col-span-2">
              <span className="text-xs text-slate-400">Strategy Name</span>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                className="mt-1 w-full bg-[#0E131B] border border-[#222A38] rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-[#D4A843]"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-400">Instrument</span>
              <select
                value={symbol}
                onChange={(e) => setSymbol(e.target.value as TradingPair)}
                className="mt-1 w-full bg-[#0E131B] border border-[#222A38] rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-[#D4A843]"
              >
                {PAIR_LIST.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-slate-400">Timeframe</span>
              <select
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value as Timeframe)}
                className="mt-1 w-full bg-[#0E131B] border border-[#222A38] rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-[#D4A843]"
              >
                {TIMEFRAMES.map((tf) => (
                  <option key={tf} value={tf}>{tf}</option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs text-slate-400">Risk / Trade (%)</span>
              <input
                type="number"
                step="0.1"
                min="0.1"
                max="10"
                value={riskPercent}
                onChange={(e) => setRiskPercent(e.target.value)}
                className="mt-1 w-full bg-[#0E131B] border border-[#222A38] rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-[#D4A843]"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-400">Max Daily Drawdown (%)</span>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="25"
                value={maxDD}
                onChange={(e) => setMaxDD(e.target.value)}
                className="mt-1 w-full bg-[#0E131B] border border-[#222A38] rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-[#D4A843]"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-400">Min Confidence (%)</span>
              <input
                type="number"
                min="40"
                max="99"
                value={minConf}
                onChange={(e) => setMinConf(e.target.value)}
                className="mt-1 w-full bg-[#0E131B] border border-[#222A38] rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-[#D4A843]"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-400">Max Open Positions</span>
              <input
                type="number"
                min="1"
                max="20"
                value={maxPos}
                onChange={(e) => setMaxPos(e.target.value)}
                className="mt-1 w-full bg-[#0E131B] border border-[#222A38] rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-[#D4A843]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-400 mr-1">Active Sessions:</span>
              {ALL_SESSIONS.map((s) => {
                const active = sessions.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => toggleSession(s)}
                    className={`px-3 py-1.5 text-xs rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#D4A843]/15 border-[#D4A843]/60 text-amber-200'
                        : 'bg-[#0E131B] border-[#222A38] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={breakEven}
                onChange={(e) => setBreakEven(e.target.checked)}
                className="accent-[#D4A843]"
              />
              Move SL to break-even at TP1
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4A843] text-[#0B0E14] hover:bg-[#E0B857] cursor-pointer disabled:opacity-60"
            >
              {creating ? 'Saving Strategy...' : 'Save Strategy'}
            </button>
          </div>
        </form>
      )}

      {/* Strategy Profiles Grid */}
      <div className="space-y-3">
        <div className="text-xs font-medium text-slate-400">Bot Strategy Profiles</div>
        {strategies.length === 0 ? (
          <div className="bg-[#11161F] border border-[#222A38] rounded-xl px-6 py-8 text-center">
            <p className="text-sm text-slate-300">No strategy profiles configured yet.</p>
            <p className="mt-1 text-xs text-slate-500">
              Create your first profile to track risk limits, minimum confidence, and active trading sessions.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {strategies.map((st) => {
              const active = st.status === 'active';
              return (
                <div
                  key={st.id}
                  className="bg-[#11161F] border border-[#222A38] rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <span className="font-mono font-medium text-slate-200">{st.symbol}</span>
                        <span aria-hidden="true">·</span>
                        <span>{st.timeframe}</span>
                        <span aria-hidden="true">·</span>
                        <span className={active ? 'text-emerald-400 font-medium' : 'text-slate-400'}>
                          {active ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <h4 className="mt-1 text-sm font-semibold text-white">{st.name}</h4>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleStrategy(st)}
                        title={active ? 'Pause strategy' : 'Resume strategy'}
                        className="p-2 rounded-lg bg-[#161C28] border border-[#222A38] text-slate-300 hover:text-white cursor-pointer"
                      >
                        {active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteStrategy(st.id)}
                        title="Delete strategy"
                        className="p-2 rounded-lg bg-[#161C28] border border-[#222A38] text-slate-400 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[#1D2432] text-xs font-mono tabular-nums">
                    <div>
                      <div className="font-sans text-[11px] text-slate-500">Risk / Trade</div>
                      <div className="mt-0.5 text-slate-100">{st.riskPercent}%</div>
                    </div>
                    <div>
                      <div className="font-sans text-[11px] text-slate-500">Max DD</div>
                      <div className="mt-0.5 text-slate-100">{st.maxDailyDrawdown}%</div>
                    </div>
                    <div>
                      <div className="font-sans text-[11px] text-slate-500">Min Conf.</div>
                      <div className="mt-0.5 text-slate-100">{st.minConfidence}%</div>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Sessions: {st.sessions.join(' · ')}
                    {st.breakEvenAtTp1 ? ' · Auto BE at TP1' : ''}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Order Queue Table */}
      <div className="bg-[#11161F] border border-[#222A38] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#222A38] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Queued MT5 Instructions</h3>
            <p className="text-[11px] text-slate-400">
              Paper-queued orders ready to export via JSON or the MQL5 bridge template below.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {orders.length} orders
          </span>
        </div>

        {orders.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-slate-500">
            Queue a setup from Market Brain or Trade Lens to prepare an MT5 order payload.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#222A38] text-slate-400 text-left">
                  <th className="px-4 py-2.5 font-medium">Instrument</th>
                  <th className="px-4 py-2.5 font-medium">Side</th>
                  <th className="px-4 py-2.5 font-medium text-right">Entry</th>
                  <th className="px-4 py-2.5 font-medium text-right">SL</th>
                  <th className="px-4 py-2.5 font-medium text-right">TP2</th>
                  <th className="px-4 py-2.5 font-medium text-right">Lots</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D2432] font-mono tabular-nums">
                {orders.map((order) => {
                  const terminal = order.status === 'closed' || order.status === 'cancelled';
                  return (
                    <tr key={order.id} className="hover:bg-[#161C28]/50">
                      <td className="px-4 py-3 font-sans font-medium text-slate-100 whitespace-nowrap">
                        {order.symbol}
                        <span className="text-slate-500 font-normal">{brokerSuffix}</span>
                      </td>
                      <td
                        className={`px-4 py-3 font-medium ${
                          order.side === 'BUY' ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {order.side} {order.orderType}
                      </td>
                      <td className="px-4 py-3 text-right text-[#D4A843]">
                        {formatPrice(order.entryPrice, order.symbol)}
                      </td>
                      <td className="px-4 py-3 text-right text-red-400">
                        {formatPrice(order.stopLoss, order.symbol)}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-400">
                        {formatPrice(order.takeProfit2, order.symbol)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-200">
                        {order.lotSize.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 font-sans text-slate-300 capitalize">
                        {order.status}
                      </td>
                      <td className="px-4 py-3 text-right font-sans whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {!terminal && (
                            <select
                              value={order.status}
                              onChange={(e) =>
                                onUpdateOrderStatus(order, e.target.value as OrderStatus)
                              }
                              className="bg-[#0E131B] border border-[#222A38] rounded px-2 py-1 text-[11px] text-slate-200 focus:outline-none"
                            >
                              <option value="queued">Queued</option>
                              <option value="exported">Exported</option>
                              <option value="executed">Executed</option>
                              <option value="closed">Closed</option>
                              <option value="cancelled">Cancelled</option>
                            </select>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteOrder(order.id)}
                            aria-label="Delete order"
                            className="text-slate-500 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MQL5 EA Template */}
      <div className="bg-[#11161F] border border-[#222A38] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#222A38] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">MQL5 Expert Advisor Bridge</h3>
            <p className="text-[11px] text-slate-400">
              Compile in MetaEditor with auto lot sizing and optional break-even protection at TP1.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={eaSymbol}
              onChange={(e) => setEaSymbol(e.target.value as TradingPair)}
              className="bg-[#0E131B] border border-[#222A38] rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-200 focus:outline-none"
            >
              {PAIR_LIST.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleCopyEa}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#161C28] border border-[#222A38] text-slate-200 hover:border-[#D4A843]/60 cursor-pointer"
            >
              {copiedEa ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedEa ? 'Copied' : 'Copy Code'}
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile(`PipnexDesk_${eaSymbol}.mq5`, mql5Code)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#161C28] border border-[#222A38] text-slate-200 hover:border-[#D4A843]/60 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download .mq5
            </button>
          </div>
        </div>
        <pre className="p-5 bg-[#0B0F16] text-[11px] font-mono text-slate-300 overflow-x-auto max-h-72 leading-relaxed">
          {mql5Code}
        </pre>
      </div>
    </div>
  );
}
