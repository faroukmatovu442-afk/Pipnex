import { useState } from 'react';
import { RefreshCw, ExternalLink, Globe } from 'lucide-react';
import type { MacroBriefResponse } from '../types';

const FOCUS_PRESETS = [
  'XAUUSD Gold and US Dollar (DXY)',
  'EURUSD, ECB and Federal Reserve',
  'GBPUSD and Bank of England',
  'USDJPY, Bank of Japan and US Yields',
];

function renderStructuredBrief(text: string) {
  const lines = text.split('\n');
  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={idx} className="h-2.5" />;
    const clean = trimmed.replace(/\*\*/g, '');
    if (/^(#{1,3}\s+|\d+\.\s+[A-Z])/.test(trimmed)) {
      return (
        <h4
          key={idx}
          className="text-sm font-semibold text-white pt-2 pb-0.5 tracking-tight"
        >
          {clean.replace(/^#{1,3}\s+/, '')}
        </h4>
      );
    }
    if (/^[-*]\s+/.test(trimmed)) {
      return (
        <p key={idx} className="text-sm text-slate-300 leading-relaxed pl-4 relative">
          <span className="absolute left-0 top-2 w-1.5 h-1.5 rounded-full bg-[#D4A843]/70" />
          {clean.replace(/^[-*]\s+/, '')}
        </p>
      );
    }
    return (
      <p key={idx} className="text-sm text-slate-300 leading-relaxed">
        {clean}
      </p>
    );
  });
}

export function MacroBriefView() {
  const [focus, setFocus] = useState(FOCUS_PRESETS[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<MacroBriefResponse | null>(null);

  const loadBrief = async (topic = focus) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/market/macro', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ focus: topic }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load macro brief.');
      setData(json as MacroBriefResponse);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load macro brief.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-white">Macro Context Brief</h2>
          <p className="mt-1 text-sm text-slate-400">
            Search-grounded fundamental outlook for Gold, DXY, Treasury yields, and major FX pairs.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => loadBrief()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4A843] text-[#0B0E14] hover:bg-[#E0B857] disabled:opacity-60 cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Fetching Brief...' : 'Generate Macro Brief'}
        </button>
      </div>

      {/* Focus presets */}
      <div className="flex flex-wrap items-center gap-2">
        {FOCUS_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => {
              setFocus(preset);
              loadBrief(preset);
            }}
            className={`px-3.5 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
              focus === preset
                ? 'bg-[#1A2230] border-[#D4A843]/60 text-white'
                : 'bg-[#11161F] border-[#222A38] text-slate-400 hover:text-slate-200'
            }`}
          >
            {preset}
          </button>
        ))}
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-[#11161F] border border-[#222A38] rounded-xl p-6 space-y-3">
          <div className="h-4 w-56 bg-[#1B2331] rounded animate-pulse" />
          <div className="h-3.5 w-full bg-[#1B2331] rounded animate-pulse" />
          <div className="h-3.5 w-11/12 bg-[#1B2331] rounded animate-pulse" />
          <div className="h-3.5 w-3/4 bg-[#1B2331] rounded animate-pulse" />
        </div>
      ) : data ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-[#11161F] border border-[#222A38] rounded-xl p-6 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400 pb-3 border-b border-[#222A38]">
              <span className="font-medium text-slate-200">{focus}</span>
              <span className="font-mono tabular-nums">
                {new Date(data.generatedAt).toLocaleTimeString('en-US', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
            <div className="pt-2 space-y-1">{renderStructuredBrief(data.brief)}</div>
          </div>

          <div className="lg:col-span-4 bg-[#11161F] border border-[#222A38] rounded-xl p-5 space-y-3">
            <h3 className="text-xs font-semibold text-slate-200">Grounded Sources</h3>
            {data.sources.length === 0 ? (
              <p className="text-xs text-slate-500">No external citations returned for this query.</p>
            ) : (
              <div className="divide-y divide-[#1D2432]">
                {data.sources.map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="py-2.5 flex items-start justify-between gap-2 text-xs text-slate-300 hover:text-[#D4A843] transition-colors"
                  >
                    <span className="line-clamp-2">{src.title || src.url}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-500" />
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-[#11161F] border border-[#222A38] rounded-xl p-10 text-center flex flex-col items-center">
          <div className="w-12 h-12 rounded-xl bg-[#161C28] border border-[#222A38] flex items-center justify-center text-slate-400 mb-3">
            <Globe className="w-5 h-5" />
          </div>
          <div className="text-sm font-medium text-slate-200">Ready for your macro briefing</div>
          <p className="mt-1 text-xs text-slate-400 max-w-sm leading-relaxed">
            Choose a market theme above to fetch current central bank drivers, Treasury yield shifts, and news catalysts with source links.
          </p>
        </div>
      )}
    </div>
  );
}
