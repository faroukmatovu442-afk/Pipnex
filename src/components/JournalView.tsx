import { useMemo, useState } from 'react';
import { Download, Trash2, Check, X } from 'lucide-react';
import type { PlanStatus, TradePlanDoc } from '../types';
import { formatPrice, formatSignalTime } from '../lib/marketData';
import { downloadTextFile } from '../lib/mql5Template';
import { AuthPrompt } from './AuthPrompt';

interface JournalViewProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  plans: TradePlanDoc[];
  onUpdatePlan: (plan: TradePlanDoc, status: PlanStatus, notes: string) => Promise<void>;
  onDeletePlan: (id: string) => Promise<void>;
}

const STATUS_OPTIONS: Array<{ value: 'all' | PlanStatus; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'draft', label: 'Draft' },
  { value: 'hit_tp1', label: 'Hit TP1' },
  { value: 'hit_tp2', label: 'Hit TP2' },
  { value: 'stopped', label: 'Stopped' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function JournalView({
  isAuthenticated,
  onSignIn,
  plans,
  onUpdatePlan,
  onDeletePlan,
}: JournalViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | PlanStatus>('all');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plans.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (q && !`${p.symbol} ${p.marketStructure} ${p.notes || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [plans, statusFilter, search]);

  const metrics = useMemo(() => {
    const total = plans.length;
    const wins = plans.filter((p) => p.status === 'hit_tp1' || p.status === 'hit_tp2').length;
    const losses = plans.filter((p) => p.status === 'stopped').length;
    const closedCount = wins + losses;
    const winRate = closedCount > 0 ? Math.round((wins / closedCount) * 100) : null;
    const avgRR =
      total > 0
        ? (plans.reduce((acc, p) => acc + (Number(p.riskReward) || 0), 0) / total).toFixed(2)
        : '0.00';
    const activeCount = plans.filter((p) => p.status === 'active' || p.status === 'draft').length;
    return { total, winRate, avgRR, activeCount, closedCount };
  }, [plans]);

  const handleExportCsv = () => {
    const header = [
      'Symbol',
      'Timeframe',
      'Source',
      'Bias',
      'Grade',
      'Confidence',
      'Entry',
      'StopLoss',
      'TP1',
      'TP2',
      'RR',
      'Status',
      'SentAt',
      'Notes',
    ];
    const rows = filtered.map((p) => [
      p.symbol,
      p.timeframe,
      p.source,
      p.bias,
      p.grade,
      p.confidence,
      p.entryPrice,
      p.stopLoss,
      p.takeProfit1,
      p.takeProfit2,
      p.riskReward,
      p.status,
      p.createdAt ? p.createdAt.toDate().toISOString() : '',
      `"${(p.notes || '').replace(/"/g, '""')}"`,
    ]);
    downloadTextFile(
      'pipnex-trade-journal.csv',
      [header.join(','), ...rows.map((r) => r.join(','))].join('\n'),
      'text/csv;charset=utf-8'
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-white">Trade Journal</h2>
          <p className="mt-1 text-sm text-slate-400">
            Track outcomes, review SMC execution discipline, and export your saved setup history.
          </p>
        </div>
        <button
          type="button"
          disabled={!filtered.length}
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#161C28] border border-[#222A38] text-slate-200 hover:border-[#D4A843]/60 disabled:opacity-40 cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          Download CSV
        </button>
      </div>

      {!isAuthenticated && (
        <AuthPrompt
          message="Sign in with Google to persist your analyzed trade plans and review journal performance."
          onSignIn={onSignIn}
        />
      )}

      {/* Flat horizontal KPI strip computed strictly from user records */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#222A38] bg-[#11161F] border border-[#222A38] rounded-xl">
        <div className="px-5 py-4">
          <div className="text-xs text-slate-400">Saved Setups</div>
          <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-white">
            {metrics.total}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-400">Active / Draft</div>
          <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-[#D4A843]">
            {metrics.activeCount}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-400">Closed Win Rate</div>
          <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-emerald-400">
            {metrics.winRate === null ? '—' : `${metrics.winRate}%`}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-400">Average R:R</div>
          <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-100">
            1 : {metrics.avgRR}
          </div>
        </div>
      </div>

      {/* Filter & search toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#11161F] border border-[#222A38] rounded-lg">
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setStatusFilter(opt.value)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === opt.value
                  ? 'bg-[#1D2533] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          placeholder="Search pair or structure..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full md:w-64 bg-[#11161F] border border-[#222A38] rounded-lg px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#D4A843]"
        />
      </div>

      {/* Ledger table */}
      <div className="bg-[#11161F] border border-[#222A38] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <div className="text-sm font-medium text-slate-300">No trade plans logged</div>
            <p className="mt-1 text-xs text-slate-500">
              Run an analysis in Market Brain or Trade Lens and save it to track outcomes here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#222A38] text-left text-slate-400">
                  <th className="px-4 py-3 font-medium">Instrument</th>
                  <th className="px-4 py-3 font-medium">Bias</th>
                  <th className="px-4 py-3 font-medium text-right">Entry</th>
                  <th className="px-4 py-3 font-medium text-right">SL</th>
                  <th className="px-4 py-3 font-medium text-right">TP2</th>
                  <th className="px-4 py-3 font-medium text-right">R:R</th>
                  <th className="px-4 py-3 font-medium text-right">Sent</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Notes</th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D2432] font-mono tabular-nums">
                {filtered.map((plan) => {
                  const terminal =
                    plan.status === 'hit_tp2' ||
                    plan.status === 'stopped' ||
                    plan.status === 'cancelled';
                  const isEditing = editingId === plan.id;
                  const sent = formatSignalTime(
                    plan.createdAt ? plan.createdAt.toDate().toISOString() : undefined
                  );

                  return (
                    <tr key={plan.id} className="hover:bg-[#161C28]/40 align-top">
                      <td className="px-4 py-3 font-sans whitespace-nowrap">
                        <div className="font-semibold text-slate-100">{plan.symbol}</div>
                        <div className="text-[11px] text-slate-500">
                          {plan.timeframe} · {plan.source === 'trade_lens' ? 'Lens' : 'Brain'} · {plan.grade}
                        </div>
                      </td>
                      <td
                        className={`px-4 py-3 font-medium ${
                          plan.bias === 'LONG'
                            ? 'text-emerald-400'
                            : plan.bias === 'SHORT'
                            ? 'text-red-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {plan.bias}
                        <div className="text-[11px] text-slate-500 font-normal">
                          {Math.round(plan.confidence)}%
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right text-[#D4A843]">
                        {formatPrice(plan.entryPrice, plan.symbol)}
                      </td>
                      <td className="px-4 py-3 text-right text-red-400">
                        {formatPrice(plan.stopLoss, plan.symbol)}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-400">
                        {formatPrice(plan.takeProfit2, plan.symbol)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-200">
                        1:{Number(plan.riskReward || 0).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-400 whitespace-nowrap">
                        <div>{sent.dateTimeText}</div>
                        {sent.relative && (
                          <div className="text-[10px] text-slate-500">{sent.relative}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-sans">
                        {terminal ? (
                          <span
                            className={`text-xs font-medium capitalize ${
                              plan.status === 'hit_tp2'
                                ? 'text-emerald-400'
                                : plan.status === 'stopped'
                                ? 'text-red-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {plan.status.replace('_', ' ')}
                          </span>
                        ) : (
                          <select
                            value={plan.status}
                            onChange={(e) =>
                              onUpdatePlan(
                                plan,
                                e.target.value as PlanStatus,
                                plan.notes || ''
                              )
                            }
                            className="bg-[#0E131B] border border-[#222A38] rounded px-2 py-1 text-[11px] text-slate-200 focus:outline-none"
                          >
                            <option value="draft">Draft</option>
                            <option value="active">Active</option>
                            <option value="hit_tp1">Hit TP1</option>
                            <option value="hit_tp2">Hit TP2</option>
                            <option value="stopped">Stopped</option>
                            <option value="cancelled">Cancelled</option>
                          </select>
                        )}
                      </td>
                      <td className="px-4 py-3 font-sans max-w-[220px]">
                        {isEditing ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              value={draftNote}
                              onChange={(e) => setDraftNote(e.target.value.slice(0, 500))}
                              className="w-full bg-[#0E131B] border border-[#222A38] rounded px-2 py-1 text-[11px] text-slate-100 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                await onUpdatePlan(plan, plan.status, draftNote);
                                setEditingId(null);
                              }}
                              className="text-emerald-400 hover:text-emerald-300 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="text-slate-400 hover:text-slate-200 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={terminal}
                            onClick={() => {
                              setEditingId(plan.id);
                              setDraftNote(plan.notes || '');
                            }}
                            className="text-left text-[11px] text-slate-400 hover:text-slate-200 disabled:hover:text-slate-400 line-clamp-2 cursor-pointer disabled:cursor-default"
                          >
                            {plan.notes || (terminal ? '—' : 'Add note')}
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-sans">
                        <button
                          type="button"
                          onClick={() => onDeletePlan(plan.id)}
                          aria-label="Delete trade plan"
                          className="text-slate-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
