import { useEffect, useMemo, useRef, useState } from 'react';
import type { AnalyzedTradePlan } from '../types';
import { formatPrice, type Candle, type SmcMarker, type SmcZone } from '../lib/marketData';

interface TradingChartProps {
  symbol: string;
  timeframe: string;
  feedLabel?: string;
  lastUpdatedIso?: string;
  candles: Candle[];
  zones: SmcZone[];
  markers: SmcMarker[];
  activePlan: AnalyzedTradePlan | null;
  showOrderBlocks: boolean;
  showFvg: boolean;
  showLiquidity: boolean;
  showPlanLevels: boolean;
}

export function TradingChart({
  symbol,
  timeframe,
  feedLabel,
  lastUpdatedIso,
  candles,
  zones,
  markers,
  activePlan,
  showOrderBlocks,
  showFvg,
  showLiquidity,
  showPlanLevels,
}: TradingChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 840, height: 420 });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 120 && rect.height > 120) {
        setSize({
          width: Math.floor(rect.width),
          height: Math.floor(rect.height),
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const priceBounds = useMemo(() => {
    if (!candles.length) return { min: 0, max: 1 };
    let min = Infinity;
    let max = -Infinity;
    for (const c of candles) {
      if (c.low < min) min = c.low;
      if (c.high > max) max = c.high;
    }
    if (showPlanLevels && activePlan && activePlan.symbol === symbol) {
      const levels = [
        activePlan.entryPrice,
        activePlan.stopLoss,
        activePlan.takeProfit1,
        activePlan.takeProfit2,
      ].filter((n) => Number.isFinite(n) && n > 0);
      for (const lv of levels) {
        // Guard against wildly mismatched plan prices
        if (lv >= min * 0.85 && lv <= max * 1.15) {
          if (lv < min) min = lv;
          if (lv > max) max = lv;
        }
      }
    }
    const pad = (max - min) * 0.1 || 1;
    return { min: min - pad, max: max + pad };
  }, [candles, activePlan, showPlanLevels, symbol]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (!candles.length) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size.width * dpr;
    canvas.height = size.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const padLeft = 10;
    const padRight = 76;
    const padTop = 20;
    const padBottom = 28;
    const chartW = Math.max(100, size.width - padLeft - padRight);
    const chartH = Math.max(100, size.height - padTop - padBottom);
    const volH = chartH * 0.14;
    const priceH = chartH - volH - 6;

    const range = priceBounds.max - priceBounds.min || 1;
    const toY = (p: number) => padTop + ((priceBounds.max - p) / range) * priceH;
    const stepX = chartW / candles.length;
    const toX = (idx: number) => padLeft + idx * stepX + stepX / 2;

    // Background
    ctx.fillStyle = '#0E131B';
    ctx.fillRect(0, 0, size.width, size.height);

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';

    const gridRows = 6;
    for (let i = 0; i <= gridRows; i += 1) {
      const y = padTop + (priceH / gridRows) * i;
      const priceVal = priceBounds.max - (range / gridRows) * i;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + chartW, y);
      ctx.stroke();

      ctx.fillStyle = '#738299';
      ctx.textAlign = 'left';
      ctx.fillText(formatPrice(priceVal, symbol), padLeft + chartW + 8, y);
    }

    // Time ticks
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const tickStep = Math.max(8, Math.floor(candles.length / 7));
    for (let i = 4; i < candles.length; i += tickStep) {
      const x = toX(i);
      ctx.beginPath();
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, padTop + chartH);
      ctx.stroke();
      ctx.fillStyle = '#64748B';
      ctx.fillText(candles[i].label, x, padTop + chartH + 8);
    }

    // SMC Zones (Order Blocks & FVG)
    for (const z of zones) {
      const isOb = z.type === 'OB_BULL' || z.type === 'OB_BEAR';
      const isFvg = z.type === 'FVG_BULL' || z.type === 'FVG_BEAR';
      if (isOb && !showOrderBlocks) continue;
      if (isFvg && !showFvg) continue;

      const x1 = padLeft + z.startIndex * stepX;
      const x2 = padLeft + chartW;
      const yTop = toY(Math.max(z.priceHigh, z.priceLow));
      const yBot = toY(Math.min(z.priceHigh, z.priceLow));
      const h = Math.max(6, yBot - yTop);

      if (z.type === 'OB_BULL') {
        ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.42)';
      } else if (z.type === 'OB_BEAR') {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.12)';
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.42)';
      } else if (z.type === 'FVG_BULL') {
        ctx.fillStyle = 'rgba(212, 168, 67, 0.10)';
        ctx.strokeStyle = 'rgba(212, 168, 67, 0.36)';
      } else {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.10)';
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.36)';
      }

      ctx.fillRect(x1, yTop, x2 - x1, h);
      ctx.lineWidth = 1;
      ctx.strokeRect(x1, yTop, x2 - x1, h);

      ctx.font = '10px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = isOb
        ? z.type === 'OB_BULL'
          ? 'rgba(110, 231, 183, 0.9)'
          : 'rgba(252, 165, 165, 0.9)'
        : 'rgba(240, 203, 115, 0.9)';
      ctx.fillText(z.label, x1 + 6, yTop + 3);
    }

    // Volume histogram
    const maxVol = Math.max(...candles.map((c) => c.volume), 1);
    const volTop = padTop + priceH + 6;
    for (let i = 0; i < candles.length; i += 1) {
      const c = candles[i];
      const barH = (c.volume / maxVol) * volH;
      const bw = Math.max(2, stepX * 0.62);
      ctx.fillStyle =
        c.close >= c.open ? 'rgba(16, 185, 129, 0.18)' : 'rgba(239, 68, 68, 0.18)';
      ctx.fillRect(toX(i) - bw / 2, volTop + volH - barH, bw, barH);
    }

    // Candlesticks
    const bodyW = Math.max(2.5, Math.min(12, stepX * 0.66));
    for (let i = 0; i < candles.length; i += 1) {
      const c = candles[i];
      const bull = c.close >= c.open;
      const color = bull ? '#10B981' : '#EF4444';
      const x = toX(i);

      // Wick
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, toY(c.high));
      ctx.lineTo(x, toY(c.low));
      ctx.stroke();

      // Body
      const yOpen = toY(c.open);
      const yClose = toY(c.close);
      const top = Math.min(yOpen, yClose);
      const height = Math.max(1.5, Math.abs(yClose - yOpen));
      ctx.fillStyle = color;
      ctx.fillRect(x - bodyW / 2, top, bodyW, height);
    }

    // SMC Markers (Liquidity sweep & BOS)
    if (showLiquidity) {
      for (const m of markers) {
        if (m.type === 'BOS' && typeof m.startIndex === 'number') {
          const x1 = toX(m.startIndex);
          const x2 = toX(m.index);
          const y = toY(m.price);
          ctx.save();
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = '#94A3B8';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x1, y);
          ctx.lineTo(x2, y);
          ctx.stroke();
          ctx.restore();

          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.fillStyle = '#CBD5E1';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(m.label, (x1 + x2) / 2, y - 4);
        } else {
          const x = toX(m.index);
          const y = toY(m.price);
          const isLow = m.type === 'SWEEP_LOW';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.fillStyle = '#D4A843';
          ctx.textAlign = 'center';
          ctx.textBaseline = isLow ? 'top' : 'bottom';
          ctx.fillText(m.label, x, isLow ? y + 6 : y - 6);
        }
      }
    }

    // Active AI Trade Plan Levels
    if (showPlanLevels && activePlan && activePlan.symbol === symbol) {
      const levels = [
        { label: 'TP2', price: activePlan.takeProfit2, color: '#10B981' },
        { label: 'TP1', price: activePlan.takeProfit1, color: '#34D399' },
        { label: 'ENTRY', price: activePlan.entryPrice, color: '#D4A843' },
        { label: 'SL', price: activePlan.stopLoss, color: '#EF4444' },
      ];

      for (const lv of levels) {
        if (!Number.isFinite(lv.price) || lv.price <= 0) continue;
        if (lv.price < priceBounds.min || lv.price > priceBounds.max) continue;
        const y = toY(lv.price);
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = lv.color;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(padLeft + chartW * 0.42, y);
        ctx.lineTo(padLeft + chartW, y);
        ctx.stroke();
        ctx.restore();

        // Axis price chip
        ctx.fillStyle = lv.color;
        ctx.fillRect(padLeft + chartW + 2, y - 9, padRight - 6, 18);
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillStyle = '#0B0E14';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(formatPrice(lv.price, symbol), padLeft + chartW + 6, y);

        // Small inline label
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillStyle = lv.color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(lv.label, padLeft + chartW * 0.42 + 4, y - 3);
      }
    }

    // Current price line
    const last = candles[candles.length - 1];
    const lastY = toY(last.close);
    ctx.save();
    ctx.setLineDash([2, 3]);
    ctx.strokeStyle = last.close >= last.open ? 'rgba(16, 185, 129, 0.55)' : 'rgba(239, 68, 68, 0.55)';
    ctx.beginPath();
    ctx.moveTo(padLeft, lastY);
    ctx.lineTo(padLeft + chartW, lastY);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = last.close >= last.open ? '#10B981' : '#EF4444';
    ctx.fillRect(padLeft + chartW + 2, lastY - 9, padRight - 6, 18);
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillStyle = '#0B0E14';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatPrice(last.close, symbol), padLeft + chartW + 6, lastY);

    // Interactive Crosshair
    if (hoverIdx !== null && hoverIdx >= 0 && hoverIdx < candles.length) {
      const c = candles[hoverIdx];
      const hx = toX(hoverIdx);
      const hy = toY(c.close);

      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, padTop);
      ctx.lineTo(hx, padTop + chartH);
      ctx.moveTo(padLeft, hy);
      ctx.lineTo(padLeft + chartW, hy);
      ctx.stroke();
      ctx.restore();
    }

    // Right border divider
    ctx.strokeStyle = '#1E2634';
    ctx.beginPath();
    ctx.moveTo(padLeft + chartW, 0);
    ctx.lineTo(padLeft + chartW, size.height);
    ctx.stroke();
  }, [
    candles,
    zones,
    markers,
    activePlan,
    showOrderBlocks,
    showFvg,
    showLiquidity,
    showPlanLevels,
    priceBounds,
    size,
    hoverIdx,
    symbol,
  ]);

  const activeCandle =
    hoverIdx !== null && candles[hoverIdx] ? candles[hoverIdx] : candles[candles.length - 1];

  return (
    <div className="flex flex-col h-full w-full">
      {/* Compact OHLC readout strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 border-b border-[#222A38] text-xs font-mono tabular-nums text-slate-400">
        <div className="flex items-center gap-3">
          <span className="font-sans font-semibold text-slate-100">{symbol}</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>{timeframe}</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="text-slate-400">{feedLabel || 'Live Exchange Feed'}</span>
          {lastUpdatedIso && (
            <>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="text-slate-500">
                {new Date(lastUpdatedIso).toLocaleTimeString('en-US', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </>
          )}
        </div>
        {activeCandle && (
          <div className="flex items-center gap-3 text-[11px]">
            <span>O <strong className="text-slate-200 font-medium">{formatPrice(activeCandle.open, symbol)}</strong></span>
            <span>H <strong className="text-slate-200 font-medium">{formatPrice(activeCandle.high, symbol)}</strong></span>
            <span>L <strong className="text-slate-200 font-medium">{formatPrice(activeCandle.low, symbol)}</strong></span>
            <span>C <strong className={activeCandle.close >= activeCandle.open ? 'text-emerald-400 font-medium' : 'text-red-400 font-medium'}>{formatPrice(activeCandle.close, symbol)}</strong></span>
          </div>
        )}
      </div>

      {/* Canvas Viewport */}
      <div
        ref={containerRef}
        className="relative flex-1 min-h-[340px] w-full overflow-hidden cursor-crosshair select-none"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = e.clientX - rect.left - 10;
          const chartW = Math.max(100, rect.width - 86);
          if (x < 0 || x > chartW || !candles.length) {
            setHoverIdx(null);
            return;
          }
          const idx = Math.floor((x / chartW) * candles.length);
          setHoverIdx(Math.max(0, Math.min(candles.length - 1, idx)));
        }}
        onMouseLeave={() => setHoverIdx(null)}
      >
        {candles.length === 0 ? (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-500">
            No market bars available for {symbol} {timeframe}.
          </div>
        ) : null}
        <canvas ref={canvasRef} className="block w-full h-full" />
      </div>
    </div>
  );
}
