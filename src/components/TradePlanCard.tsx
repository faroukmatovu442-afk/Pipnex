import { useMemo, useState } from 'react';
import { BookmarkPlus, Check, Clock, ArrowUpRight, ArrowDownRight, Minus, Send } from 'lucide-react';
import type { AnalyzedTradePlan } from '../types';
import { calculatePositionSize, formatPrice, formatSignalTime } from '../lib/marketData';

interface TradePlanCardProps {
  plan: AnalyzedTradePlan;
  accountBalance: number;
  defaultRiskPercent: number;
  accountCurrency: string;
  onSavePlan: (plan: AnalyzedTradePlan, lotSize: number, riskAmount: number) => Promise<void>;
  onQueueMt5: (plan: AnalyzedTradePlan, lotSize: number, riskAmount: number, riskPct: number) => Promise<void>;
  saving?: boolean;
  queuing?: boolean;
  savedFlag?: boolean;
  queuedFlag?: boolean;
}

export function TradePlanCard({
  plan,
  accountBalance,
  defaultRiskPercent,
  accountCurrency,
  onSavePlan,
  onQueueMt5,
  saving = false,
  queuing = false,
  savedFlag = false,
  queuedFlag = false,
}: TradePlanCardProps) {
  const [balanceInput, setBalanceInput] = useState<string>(String(accountBalance || 10000));
  const [riskInput, setRiskInput] = useState<string>(String(defaultRiskPercent || 1));

  const sizing = useMemo(
    () =>
      calculatePositionSize({
        symbol: plan.symbol,
        accountBalance: Number(balanceInput) || 0,
        riskPercent: Number(riskInput) || 0,
        entryPrice: plan.entryPrice,
        stopLoss: plan.stopLoss,
      }),
    [plan.symbol, plan.entryPrice, plan.stopLoss, balanceInput, riskInput]
  );

  const isLong = plan.bias === 'LONG';
  const isShort = plan.bias === 'SHORT';

  return (
    <div className="bg-[#11161F] border border-[#222A38] rounded-xl overflow-hidden">
      {/* Header summary */}
      <div className="px-5 py-4 border-b border-[#222A38] flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="font-semibold text-slate-100">{plan.symbol}</span>
            <span aria-hidden="true">·</span>
            <span>{plan.timeframe}</span>
            <span aria-hidden="true">·</span>
            <span>Grade {plan.grade}</span>
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            {isLong ? (
              <ArrowUpRight className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : isShort ? (
              <ArrowDownRight className="w-5 h-5 text-red-400 shrink-0" />
            ) : (
              <Minus className="w-5 h-5 text-amber-400 shrink-0" />
            )}
            <h3
              className={`text-lg font-semibold tracking-tight ${
                isLong ? 'text-emerald-400' : isShort ? 'text-red-400' : 'text-amber-300'
              }`}
            >
              {plan.bias === 'LONG' ? 'Bullish Setup' : plan.bias === 'SHORT' ? 'Bearish Setup' : 'Stand Aside'}
            </h3>
          </div>
        </div>

        <div className="text-right shrink-0 space-y-1">
          <div className="text-[11px] text-slate-400">Confidence</div>
          <div className="text-xl font-mono font-semibold tabular-nums text-slate-100">
            {Math.round(plan.confidence)}%
          </div>
          {plan.sentAt && (() => {
            const t = formatSignalTime(plan.sentAt);
            return (
              <div className="inline-flex items-center justify-end gap-1 text-[11px] font-mono tabular-nums text-slate-400">
                <Clock className="w-3 h-3 text-[#D4A843]" />
                <span>Sent {t.dateTimeText}</span>
                {t.relative && <span className="text-slate-500">({t.relative})</span>}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Price levels grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 divide-x divide-y divide-[#222A38] border-b border-[#222A38] text-xs">
        <div className="px-4 py-3">
          <div className="text-slate-400">Entry</div>
          <div className="mt-0.5 font-mono font-semibold tabular-nums text-[#D4A843] text-sm">
            {formatPrice(plan.entryPrice, plan.symbol)}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-slate-400">Stop Loss</div>
          <div className="mt-0.5 font-mono font-semibold tabular-nums text-red-400 text-sm">
            {formatPrice(plan.stopLoss, plan.symbol)}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-slate-400">Risk / Reward</div>
          <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-100 text-sm">
            1 : {Number(plan.riskReward || 0).toFixed(2)}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-slate-400">Target 1</div>
          <div className="mt-0.5 font-mono font-medium tabular-nums text-emerald-400 text-sm">
            {formatPrice(plan.takeProfit1, plan.symbol)}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-slate-400">Target 2</div>
          <div className="mt-0.5 font-mono font-medium tabular-nums text-emerald-400 text-sm">
            {formatPrice(plan.takeProfit2, plan.symbol)}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-slate-400">Stop Distance</div>
          <div className="mt-0.5 font-mono font-medium tabular-nums text-slate-200 text-sm">
            {sizing.stopPips} pips
          </div>
        </div>
      </div>

      {/* SMC Structure breakdown */}
      <div className="px-5 py-4 space-y-3 border-b border-[#222A38] text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="text-slate-500">Market Structure</div>
            <div className="mt-0.5 text-slate-200">{plan.marketStructure}</div>
          </div>
          <div>
            <div className="text-slate-500">Order Block</div>
            <div className="mt-0.5 font-mono text-slate-200 tabular-nums">{plan.orderBlockZone}</div>
          </div>
          <div>
            <div className="text-slate-500">Liquidity Sweep</div>
            <div className="mt-0.5 text-slate-200">{plan.liquiditySweep}</div>
          </div>
          {plan.fvgZone && (
            <div>
              <div className="text-slate-500">Fair Value Gap</div>
              <div className="mt-0.5 font-mono text-slate-200 tabular-nums">{plan.fvgZone}</div>
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-[#1D2432]">
          <div className="text-slate-500">Analysis Rationale</div>
          <p className="mt-1 text-slate-300 leading-relaxed">{plan.rationale}</p>
        </div>

        <div>
          <div className="text-slate-500">Invalidation</div>
          <p className="mt-0.5 text-amber-300/90 leading-relaxed">{plan.invalidation}</p>
        </div>

        {plan.catalysts && plan.catalysts.length > 0 && (
          <div>
            <div className="text-slate-500">Confluence Factors</div>
            <div className="mt-1 text-slate-300 leading-relaxed">
              {plan.catalysts.join(' · ')}
            </div>
          </div>
        )}
      </div>

      {/* Risk & Lot Size Calculator */}
      <div className="px-5 py-4 border-b border-[#222A38] bg-[#0E131B]/60">
        <div className="text-xs font-medium text-slate-300 mb-3">Position Sizing Calculator</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
          <label className="block">
            <span className="text-[11px] text-slate-400">Balance ({accountCurrency})</span>
            <input
              type="number"
              min="100"
              step="100"
              value={balanceInput}
              onChange={(e) => setBalanceInput(e.target.value)}
              className="mt-1 w-full bg-[#11161F] border border-[#222A38] rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-[#D4A843]"
            />
          </label>
          <label className="block">
            <span className="text-[11px] text-slate-400">Risk (%)</span>
            <input
              type="number"
              min="0.1"
              max="10"
              step="0.1"
              value={riskInput}
              onChange={(e) => setRiskInput(e.target.value)}
              className="mt-1 w-full bg-[#11161F] border border-[#222A38] rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-[#D4A843]"
            />
          </label>
          <div>
            <div className="text-[11px] text-slate-400">Risk Amount</div>
            <div className="mt-1.5 text-sm font-mono font-semibold tabular-nums text-slate-100">
              {sizing.riskAmount.toFixed(2)} {accountCurrency}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Suggested Lots</div>
            <div className="mt-1.5 text-sm font-mono font-semibold tabular-nums text-[#D4A843]">
              {sizing.lotSize.toFixed(2)}
            </div>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="px-5 py-3.5 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={saving || savedFlag}
          onClick={() => onSavePlan(plan, sizing.lotSize, sizing.riskAmount)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1A2230] text-slate-100 border border-[#2B3548] hover:border-[#D4A843]/60 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
        >
          {savedFlag ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
          {savedFlag ? 'Saved to Journal' : saving ? 'Saving...' : 'Save Trade Plan'}
        </button>

        {plan.bias !== 'WAIT' && (
          <button
            type="button"
            disabled={queuing || queuedFlag}
            onClick={() =>
              onQueueMt5(plan, sizing.lotSize, sizing.riskAmount, Number(riskInput) || 1)
            }
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4A843] text-[#0B0E14] hover:bg-[#E0B857] transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            {queuedFlag ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
            {queuedFlag ? 'Queued for MT5' : queuing ? 'Queuing...' : 'Queue for MT5'}
          </button>
        )}
      </div>
    </div>
  );
}
