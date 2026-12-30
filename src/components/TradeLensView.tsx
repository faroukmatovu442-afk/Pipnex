import { useRef, useState } from 'react';
import { Upload, ScanLine, X, Image as ImageIcon } from 'lucide-react';
import type { AnalyzedTradePlan } from '../types';
import { TradePlanCard } from './TradePlanCard';

const SAMPLE_CHARTS = [
  {
    id: 'xauusd_15m',
    title: 'XAUUSD 15m',
    subtitle: 'Demand zone sweep & BOS',
    url: '/src/assets/images/sample_xauusd_chart_1798642319517.jpg',
    pairHint: 'XAUUSD',
    timeframeHint: '15m',
  },
  {
    id: 'eurusd_1h',
    title: 'EURUSD 1H',
    subtitle: 'Equal highs sweep & supply',
    url: '/src/assets/images/sample_eurusd_chart_1798642319989.jpg',
    pairHint: 'EURUSD',
    timeframeHint: '1H',
  },
];

interface TradeLensViewProps {
  accountBalance: number;
  defaultRiskPercent: number;
  accountCurrency: string;
  onSavePlan: (
    plan: AnalyzedTradePlan,
    lotSize: number,
    riskAmount: number,
    source: 'trade_lens'
  ) => Promise<void>;
  onQueueMt5: (
    plan: AnalyzedTradePlan,
    lotSize: number,
    riskAmount: number,
    riskPct: number,
    source: 'trade_lens'
  ) => Promise<void>;
}

export function TradeLensView({
  accountBalance,
  defaultRiskPercent,
  accountCurrency,
  onSavePlan,
  onQueueMt5,
}: TradeLensViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [pairHint, setPairHint] = useState<string>('');
  const [timeframeHint, setTimeframeHint] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzedTradePlan | null>(null);
  const [saving, setSaving] = useState(false);
  const [queuing, setQueuing] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [queuedFlag, setQueuedFlag] = useState(false);

  const handleFile = (file: File) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Upload a PNG, JPEG, or WebP chart screenshot.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setError('Image must be under 6 MB.');
      return;
    }
    setError(null);
    setResult(null);
    setSavedFlag(false);
    setQueuedFlag(false);
    setMimeType(file.type);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setPreviewUrl(dataUrl);
      setImageBase64(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const loadSample = async (sample: (typeof SAMPLE_CHARTS)[number]) => {
    setError(null);
    setResult(null);
    setSavedFlag(false);
    setQueuedFlag(false);
    setPairHint(sample.pairHint);
    setTimeframeHint(sample.timeframeHint);
    setPreviewUrl(sample.url);
    try {
      const res = await fetch(sample.url);
      if (!res.ok) throw new Error('Could not load sample chart.');
      const blob = await res.blob();
      setMimeType(blob.type || 'image/jpeg');
      const reader = new FileReader();
      reader.onload = () => setImageBase64(String(reader.result || ''));
      reader.readAsDataURL(blob);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load sample chart.');
    }
  };

  const runScan = async () => {
    if (!imageBase64) {
      setError('Select or upload a chart screenshot first.');
      return;
    }
    setLoading(true);
    setError(null);
    setSavedFlag(false);
    setQueuedFlag(false);
    try {
      const res = await fetch('/api/analyze/chart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          mimeType,
          pairHint,
          timeframeHint,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Trade Lens analysis failed.');
      }
      setResult({
        ...(data.plan as AnalyzedTradePlan),
        sentAt: typeof data.analyzedAt === 'string' ? data.analyzedAt : new Date().toISOString(),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Trade Lens analysis failed.');
    } finally {
      setLoading(false);
    }
  };

  const clearChart = () => {
    setPreviewUrl(null);
    setImageBase64('');
    setResult(null);
    setError(null);
    setSavedFlag(false);
    setQueuedFlag(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold tracking-tight text-white">Trade Lens Chart Scanner</h2>
        <p className="text-sm text-slate-400">
          Upload a TradingView or MetaTrader screenshot to extract order blocks, liquidity sweeps, and a scored trade plan.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Upload + Sample Charts */}
        <div className="xl:col-span-6 space-y-4">
          <div className="bg-[#11161F] border border-[#222A38] rounded-xl p-5 space-y-4">
            {previewUrl ? (
              <div className="space-y-3">
                <div className="relative rounded-lg overflow-hidden border border-[#222A38] bg-[#0E131B]">
                  <img
                    src={previewUrl}
                    alt="Uploaded trading chart screenshot"
                    referrerPolicy="no-referrer"
                    className="w-full max-h-[340px] object-contain bg-[#0E131B]"
                  />
                  <button
                    type="button"
                    onClick={clearChart}
                    aria-label="Remove screenshot"
                    className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-[#0B0E14]/90 border border-[#2B3548] text-slate-300 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleFile(file);
                }}
                onClick={() => inputRef.current?.click()}
                className="border border-dashed border-[#2B364A] hover:border-[#D4A843]/70 rounded-lg bg-[#0E131B] px-6 py-12 flex flex-col items-center justify-center text-center transition-colors cursor-pointer"
              >
                <div className="w-11 h-11 rounded-lg bg-[#161C28] border border-[#222A38] flex items-center justify-center text-[#D4A843] mb-3">
                  <Upload className="w-5 h-5" />
                </div>
                <div className="text-sm font-medium text-slate-100">
                  Drop chart screenshot here or click to browse
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  PNG, JPEG, or WebP · Max 6 MB · Ensure price axis is visible
                </div>
                <input
                  ref={inputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFile(file);
                  }}
                />
              </div>
            )}

            {/* Hints */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-slate-400">Pair Hint (optional)</span>
                <input
                  type="text"
                  placeholder="e.g. XAUUSD"
                  value={pairHint}
                  onChange={(e) => setPairHint(e.target.value.toUpperCase().slice(0, 16))}
                  className="mt-1 w-full bg-[#0E131B] border border-[#222A38] rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-[#D4A843]"
                />
              </label>
              <label className="block">
                <span className="text-xs text-slate-400">Timeframe Hint (optional)</span>
                <input
                  type="text"
                  placeholder="e.g. 15m or 1H"
                  value={timeframeHint}
                  onChange={(e) => setTimeframeHint(e.target.value.slice(0, 10))}
                  className="mt-1 w-full bg-[#0E131B] border border-[#222A38] rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-[#D4A843]"
                />
              </label>
            </div>

            <label className="block">
              <span className="text-xs text-slate-400">Context Notes (optional)</span>
              <textarea
                rows={2}
                placeholder="e.g. Looking for London continuation after Asian low sweep"
                value={notes}
                onChange={(e) => setNotes(e.target.value.slice(0, 500))}
                className="mt-1 w-full bg-[#0E131B] border border-[#222A38] rounded-lg px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#D4A843] resize-none"
              />
            </label>

            {error && (
              <div className="px-3.5 py-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={loading || !imageBase64}
              onClick={runScan}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#D4A843] text-[#0B0E14] hover:bg-[#E0B857] transition-colors disabled:opacity-50 cursor-pointer"
            >
              <ScanLine className="w-4 h-4" />
              {loading ? 'Analyzing chart structure...' : 'Scan Chart with Trade Lens'}
            </button>
          </div>

          {/* Sample charts picker */}
          <div className="space-y-2.5">
            <div className="text-xs font-medium text-slate-400">Try a sample chart</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SAMPLE_CHARTS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => loadSample(s)}
                  className="group text-left bg-[#11161F] border border-[#222A38] hover:border-[#D4A843]/60 rounded-xl overflow-hidden transition-colors cursor-pointer"
                >
                  <div className="h-24 w-full overflow-hidden bg-[#0E131B]">
                    <img
                      src={s.url}
                      alt={`${s.title} sample chart`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
                    />
                  </div>
                  <div className="px-3.5 py-2.5">
                    <div className="text-xs font-semibold text-slate-100">{s.title}</div>
                    <div className="text-[11px] text-slate-400">{s.subtitle}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Trade Plan Output */}
        <div className="xl:col-span-6">
          {loading ? (
            <div className="bg-[#11161F] border border-[#222A38] rounded-xl p-6 space-y-4">
              <div className="h-5 w-44 bg-[#1B2331] rounded animate-pulse" />
              <div className="grid grid-cols-3 gap-3">
                <div className="h-14 bg-[#1B2331] rounded animate-pulse" />
                <div className="h-14 bg-[#1B2331] rounded animate-pulse" />
                <div className="h-14 bg-[#1B2331] rounded animate-pulse" />
              </div>
              <div className="h-20 bg-[#1B2331] rounded animate-pulse" />
              <div className="h-12 bg-[#1B2331] rounded animate-pulse" />
            </div>
          ) : result ? (
            <TradePlanCard
              plan={result}
              accountBalance={accountBalance}
              defaultRiskPercent={defaultRiskPercent}
              accountCurrency={accountCurrency}
              saving={saving}
              queuing={queuing}
              savedFlag={savedFlag}
              queuedFlag={queuedFlag}
              onSavePlan={async (plan, lot, risk) => {
                setSaving(true);
                try {
                  await onSavePlan(plan, lot, risk, 'trade_lens');
                  setSavedFlag(true);
                } finally {
                  setSaving(false);
                }
              }}
              onQueueMt5={async (plan, lot, risk, riskPct) => {
                setQueuing(true);
                try {
                  await onQueueMt5(plan, lot, risk, riskPct, 'trade_lens');
                  setQueuedFlag(true);
                } finally {
                  setQueuing(false);
                }
              }}
            />
          ) : (
            <div className="bg-[#11161F] border border-[#222A38] rounded-xl p-10 text-center flex flex-col items-center justify-center min-h-[320px]">
              <div className="w-12 h-12 rounded-xl bg-[#161C28] border border-[#222A38] flex items-center justify-center text-slate-400 mb-4">
                <ImageIcon className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-semibold text-slate-100">No chart scanned yet</h3>
              <p className="mt-1.5 text-xs text-slate-400 max-w-xs leading-relaxed">
                Upload a screenshot or pick a sample chart on the left to inspect key levels, order blocks, and a calculated lot size plan.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
