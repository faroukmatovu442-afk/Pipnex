export interface Candle {
  time: number;
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SmcZone {
  id: string;
  type: 'OB_BULL' | 'OB_BEAR' | 'FVG_BULL' | 'FVG_BEAR';
  label: string;
  startIndex: number;
  endIndex: number;
  priceLow: number;
  priceHigh: number;
}

export interface SmcMarker {
  id: string;
  type: 'BOS' | 'CHOCH' | 'SWEEP_LOW' | 'SWEEP_HIGH';
  label: string;
  index: number;
  price: number;
  startIndex?: number;
}

export interface ComputedSmcSignal {
  bias: 'LONG' | 'SHORT' | 'WAIT';
  trend: 'Bullish' | 'Bearish' | 'Ranging';
  confidence: number;
  grade: 'A+' | 'A' | 'B' | 'C';
  entryPrice: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  takeProfit3: number;
  riskReward: number;
  atr: number;
  marketStructure: string;
  orderBlockZone: string;
  liquiditySweep: string;
  fvgZone: string;
  rationale: string;
  invalidation: string;
  confluencePoints: string[];
  orderStyle: 'LIMIT' | 'MARKET' | 'STOP';
}

export interface SmcAnalysisResult {
  zones: SmcZone[];
  markers: SmcMarker[];
  atr: number;
  trend: 'Bullish' | 'Bearish' | 'Ranging';
  smcSummaryText: string;
  candlesSummaryText: string;
  computedSignal: ComputedSmcSignal;
}

function roundTo(val: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(val * f) / f;
}

function computeAtr(candles: Candle[], period = 14): number {
  if (candles.length < 2) return 0;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i += 1) {
    const cur = candles[i];
    const prev = candles[i - 1];
    trs.push(
      Math.max(
        cur.high - cur.low,
        Math.abs(cur.high - prev.close),
        Math.abs(cur.low - prev.close)
      )
    );
  }
  const slice = trs.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / slice.length;
}

interface SwingPoint {
  index: number;
  price: number;
}

function findSwings(candles: Candle[], lookback = 3): {
  highs: SwingPoint[];
  lows: SwingPoint[];
} {
  const highs: SwingPoint[] = [];
  const lows: SwingPoint[] = [];

  for (let i = lookback; i < candles.length - lookback; i += 1) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - lookback; j <= i + lookback; j += 1) {
      if (j === i) continue;
      if (candles[j].high >= candles[i].high) isHigh = false;
      if (candles[j].low <= candles[i].low) isLow = false;
    }
    if (isHigh) highs.push({ index: i, price: candles[i].high });
    if (isLow) lows.push({ index: i, price: candles[i].low });
  }
  return { highs, lows };
}

export function analyzeSmcStructure(
  candles: Candle[],
  symbol: string,
  timeframe: string,
  decimals: number,
  pipSize: number
): SmcAnalysisResult {
  const n = candles.length;
  const fmt = (v: number) => v.toFixed(decimals);
  const last = candles[n - 1];
  const atr = computeAtr(candles, 14) || Math.max(pipSize * 10, (last?.high ?? 1) - (last?.low ?? 0));

  if (n < 20) {
    const entry = roundTo(last?.close ?? 0, decimals);
    const sl = roundTo(entry - atr * 1.4, decimals);
    const tp1 = roundTo(entry + atr * 1.8, decimals);
    const tp2 = roundTo(entry + atr * 3.0, decimals);
    const tp3 = roundTo(entry + atr * 4.2, decimals);
    return {
      zones: [],
      markers: [],
      atr: roundTo(atr, decimals),
      trend: 'Ranging',
      smcSummaryText: 'Insufficient bars for full swing structure detection.',
      candlesSummaryText: candles
        .map((c) => `${c.label} O:${fmt(c.open)} H:${fmt(c.high)} L:${fmt(c.low)} C:${fmt(c.close)}`)
        .join('\n'),
      computedSignal: {
        bias: 'WAIT',
        trend: 'Ranging',
        confidence: 45,
        grade: 'C',
        entryPrice: entry,
        stopLoss: sl,
        takeProfit1: tp1,
        takeProfit2: tp2,
        takeProfit3: tp3,
        riskReward: 2.14,
        atr: roundTo(atr, decimals),
        marketStructure: 'Insufficient history',
        orderBlockZone: 'None confirmed',
        liquiditySweep: 'None confirmed',
        fvgZone: 'None',
        rationale: 'Awaiting more candle history to confirm institutional swing pivots.',
        invalidation: 'Stand aside until structure prints.',
        confluencePoints: ['Low bar sample'],
        orderStyle: 'LIMIT',
      },
    };
  }

  const { highs, lows } = findSwings(candles, 3);
  const zones: SmcZone[] = [];
  const markers: SmcMarker[] = [];

  // 1. Detect most recent BOS / CHoCH from confirmed swings
  let bosDir: 'BULL' | 'BEAR' | null = null;
  let lastBosIndex = -1;
  let bosLabel = '';

  const recentHighs = highs.slice(-4);
  const recentLows = lows.slice(-4);

  for (let i = Math.max(10, n - 45); i < n; i += 1) {
    const c = candles[i];
    const priorHigh = [...recentHighs].reverse().find((h) => h.index < i - 2);
    const priorLow = [...recentLows].reverse().find((l) => l.index < i - 2);

    if (priorHigh && c.close > priorHigh.price && candles[i - 1].close <= priorHigh.price) {
      const wasBear = bosDir === 'BEAR';
      bosDir = 'BULL';
      lastBosIndex = i;
      bosLabel = wasBear ? 'Bullish CHoCH' : 'Bullish BOS';
      markers.push({
        id: `bos_bull_${i}`,
        type: wasBear ? 'CHOCH' : 'BOS',
        label: bosLabel,
        startIndex: priorHigh.index,
        index: i,
        price: roundTo(priorHigh.price, decimals),
      });
    } else if (priorLow && c.close < priorLow.price && candles[i - 1].close >= priorLow.price) {
      const wasBull = bosDir === 'BULL';
      bosDir = 'BEAR';
      lastBosIndex = i;
      bosLabel = wasBull ? 'Bearish CHoCH' : 'Bearish BOS';
      markers.push({
        id: `bos_bear_${i}`,
        type: wasBull ? 'CHOCH' : 'BOS',
        label: bosLabel,
        startIndex: priorLow.index,
        index: i,
        price: roundTo(priorLow.price, decimals),
      });
    }
  }

  // Keep only the latest 2 structure break markers for visual clarity
  const finalBosMarkers = markers.filter((m) => m.type === 'BOS' || m.type === 'CHOCH').slice(-2);

  // 2. Detect liquidity sweeps (wick pierces swing extreme, body closes back inside)
  let latestSweep: SmcMarker | null = null;
  for (let i = Math.max(10, n - 35); i < n; i += 1) {
    const c = candles[i];
    const priorLow = [...lows].reverse().find((l) => l.index < i - 2 && l.index > i - 45);
    const priorHigh = [...highs].reverse().find((h) => h.index < i - 2 && h.index > i - 45);

    if (priorLow && c.low < priorLow.price && c.close > priorLow.price) {
      latestSweep = {
        id: `sweep_low_${i}`,
        type: 'SWEEP_LOW',
        label: 'SSL Sweep',
        index: i,
        price: roundTo(c.low, decimals),
      };
    } else if (priorHigh && c.high > priorHigh.price && c.close < priorHigh.price) {
      latestSweep = {
        id: `sweep_high_${i}`,
        type: 'SWEEP_HIGH',
        label: 'BSL Sweep',
        index: i,
        price: roundTo(c.high, decimals),
      };
    }
  }

  // 3. Detect most recent bullish & bearish Order Blocks before displacement
  let latestBullOb: SmcZone | null = null;
  let latestBearOb: SmcZone | null = null;

  for (let i = Math.max(5, n - 50); i < n - 2; i += 1) {
    const cur = candles[i];
    const next1 = candles[i + 1];
    const next2 = candles[i + 2];
    const moveUp = next2.close - cur.close;
    const moveDown = cur.close - next2.close;

    if (cur.close < cur.open && moveUp > atr * 1.15 && next1.close > next1.open) {
      latestBullOb = {
        id: `ob_bull_${i}`,
        type: 'OB_BULL',
        label: 'Demand OB',
        startIndex: i,
        endIndex: n - 1,
        priceLow: roundTo(cur.low, decimals),
        priceHigh: roundTo(Math.max(cur.open, cur.close), decimals),
      };
    }
    if (cur.close > cur.open && moveDown > atr * 1.15 && next1.close < next1.open) {
      latestBearOb = {
        id: `ob_bear_${i}`,
        type: 'OB_BEAR',
        label: 'Supply OB',
        startIndex: i,
        endIndex: n - 1,
        priceLow: roundTo(Math.min(cur.open, cur.close), decimals),
        priceHigh: roundTo(cur.high, decimals),
      };
    }
  }

  // 4. Detect most recent Fair Value Gap (3-candle imbalance)
  let latestBullFvg: SmcZone | null = null;
  let latestBearFvg: SmcZone | null = null;

  for (let i = Math.max(2, n - 40); i < n; i += 1) {
    const c0 = candles[i - 2];
    const c2 = candles[i];
    if (c2.low > c0.high && c2.low - c0.high >= atr * 0.18) {
      latestBullFvg = {
        id: `fvg_bull_${i}`,
        type: 'FVG_BULL',
        label: 'Bullish FVG',
        startIndex: i - 2,
        endIndex: n - 1,
        priceLow: roundTo(c0.high, decimals),
        priceHigh: roundTo(c2.low, decimals),
      };
    } else if (c0.low > c2.high && c0.low - c2.high >= atr * 0.18) {
      latestBearFvg = {
        id: `fvg_bear_${i}`,
        type: 'FVG_BEAR',
        label: 'Bearish FVG',
        startIndex: i - 2,
        endIndex: n - 1,
        priceLow: roundTo(c2.high, decimals),
        priceHigh: roundTo(c0.low, decimals),
      };
    }
  }

  // 5. Determine overall market bias objectively from EMA slope + BOS + range position
  const closeSlice = candles.slice(-20).map((c) => c.close);
  const sma20 = closeSlice.reduce((a, b) => a + b, 0) / closeSlice.length;
  const recentRangeHigh = Math.max(...candles.slice(-40).map((c) => c.high));
  const recentRangeLow = Math.min(...candles.slice(-40).map((c) => c.low));
  const rangeMid = (recentRangeHigh + recentRangeLow) / 2;
  const inDiscount = last.close < rangeMid;
  const inPremium = last.close > rangeMid;

  let bullScore = 0;
  let bearScore = 0;
  const confluencePoints: string[] = [];

  if (bosDir === 'BULL') {
    bullScore += 26;
    confluencePoints.push(`${bosLabel} confirmed on ${timeframe}`);
  } else if (bosDir === 'BEAR') {
    bearScore += 26;
    confluencePoints.push(`${bosLabel} confirmed on ${timeframe}`);
  }

  if (last.close > sma20) bullScore += 14;
  else bearScore += 14;

  if (latestSweep?.type === 'SWEEP_LOW') {
    bullScore += 18;
    confluencePoints.push(`Sell-side liquidity swept at ${fmt(latestSweep.price)}`);
  } else if (latestSweep?.type === 'SWEEP_HIGH') {
    bearScore += 18;
    confluencePoints.push(`Buy-side liquidity swept at ${fmt(latestSweep.price)}`);
  }

  if (latestBullOb && last.close >= latestBullOb.priceLow) {
    bullScore += 14;
    confluencePoints.push(`Active Demand OB ${fmt(latestBullOb.priceLow)}–${fmt(latestBullOb.priceHigh)}`);
  }
  if (latestBearOb && last.close <= latestBearOb.priceHigh) {
    bearScore += 14;
    confluencePoints.push(`Active Supply OB ${fmt(latestBearOb.priceLow)}–${fmt(latestBearOb.priceHigh)}`);
  }

  if (latestBullFvg) {
    bullScore += 8;
    confluencePoints.push(`Bullish FVG ${fmt(latestBullFvg.priceLow)}–${fmt(latestBullFvg.priceHigh)}`);
  }
  if (latestBearFvg) {
    bearScore += 8;
    confluencePoints.push(`Bearish FVG ${fmt(latestBearFvg.priceLow)}–${fmt(latestBearFvg.priceHigh)}`);
  }

  if (inDiscount) bullScore += 10;
  if (inPremium) bearScore += 10;

  const isLong = bullScore > bearScore;
  const edge = Math.abs(bullScore - bearScore);
  const bias: 'LONG' | 'SHORT' | 'WAIT' = edge < 8 ? 'WAIT' : isLong ? 'LONG' : 'SHORT';
  const trend: 'Bullish' | 'Bearish' | 'Ranging' =
    bias === 'WAIT' ? 'Ranging' : isLong ? 'Bullish' : 'Bearish';
  const rawConf = Math.max(48, Math.min(89, 50 + Math.round((Math.max(bullScore, bearScore) * 0.48))));

  // Assemble clean active zones for chart rendering
  const activeOb = isLong ? latestBullOb : latestBearOb;
  const activeFvg = isLong ? latestBullFvg : latestBearFvg;
  if (activeOb) zones.push(activeOb);
  if (activeFvg) zones.push(activeFvg);
  if (!zones.length && latestBullOb) zones.push(latestBullOb);
  if (!zones.length && latestBearOb) zones.push(latestBearOb);

  const finalMarkers: SmcMarker[] = [...finalBosMarkers];
  if (latestSweep) finalMarkers.push(latestSweep);

  // 6. Compute realistic Entry / SL / TP1 / TP2 / TP3 directly from real ATR + OB/Swing levels
  let entryPrice = last.close;
  let orderStyle: 'LIMIT' | 'MARKET' | 'STOP' = 'MARKET';
  if (activeOb) {
    const obMid = (activeOb.priceLow + activeOb.priceHigh) / 2;
    const distFromSpot = Math.abs(last.close - obMid);
    if (distFromSpot > atr * 0.25 && distFromSpot < atr * 4.5) {
      entryPrice = obMid;
      orderStyle = 'LIMIT';
    }
  }
  entryPrice = roundTo(entryPrice, decimals);

  const minRisk = Math.max(pipSize * 8, atr * 0.9);
  let stopLoss: number;
  if (isLong) {
    const rawSl = activeOb ? activeOb.priceLow - atr * 0.45 : entryPrice - atr * 1.3;
    stopLoss = roundTo(Math.min(rawSl, entryPrice - minRisk), decimals);
  } else {
    const rawSl = activeOb ? activeOb.priceHigh + atr * 0.45 : entryPrice + atr * 1.3;
    stopLoss = roundTo(Math.max(rawSl, entryPrice + minRisk), decimals);
  }

  const risk = Math.max(pipSize * 5, Math.abs(entryPrice - stopLoss));
  const tp1 = roundTo(isLong ? entryPrice + risk * 1.5 : entryPrice - risk * 1.5, decimals);
  const tp2 = roundTo(isLong ? entryPrice + risk * 2.5 : entryPrice - risk * 2.5, decimals);
  const tp3 = roundTo(isLong ? entryPrice + risk * 3.8 : entryPrice - risk * 3.8, decimals);
  const riskReward = Number((Math.abs(tp2 - entryPrice) / risk).toFixed(2));

  const structureText =
    lastBosIndex >= 0
      ? `${bosLabel} (prior swing broken)`
      : `${trend} drift · 20-bar avg ${fmt(sma20)}`;

  const obText = activeOb
    ? `${activeOb.label} ${fmt(activeOb.priceLow)} – ${fmt(activeOb.priceHigh)}`
    : `No fresh ${isLong ? 'demand' : 'supply'} OB in last 50 bars`;

  const sweepText = latestSweep
    ? `${latestSweep.label} at ${fmt(latestSweep.price)}`
    : `No sweep in last 35 bars`;

  const fvgText = activeFvg
    ? `${fmt(activeFvg.priceLow)} – ${fmt(activeFvg.priceHigh)}`
    : 'No unmitigated FVG';

  const grade: 'A+' | 'A' | 'B' | 'C' =
    rawConf >= 83 && bias !== 'WAIT'
      ? 'A+'
      : rawConf >= 75 && bias !== 'WAIT'
      ? 'A'
      : rawConf >= 64
      ? 'B'
      : 'C';

  const rationale =
    bias === 'WAIT'
      ? `${symbol} on ${timeframe} is balanced near range equilibrium (${fmt(rangeMid)}) with mixed structure signals (bull ${bullScore} vs bear ${bearScore}). Wait for a decisive candle close beyond the nearest swing before entering.`
      : `${symbol} ${timeframe} reads ${trend.toLowerCase()} with spot at ${fmt(last.close)} (${inDiscount ? 'discount' : 'premium'} half of the 40-bar range). ${obText}. ${sweepText}. Entry uses a ${orderStyle.toLowerCase()} level anchored to real ATR(14) = ${fmt(atr)}.`;

  const invalidation = isLong
    ? `A ${timeframe} candle close below ${fmt(stopLoss)} invalidates the bullish setup.`
    : `A ${timeframe} candle close above ${fmt(stopLoss)} invalidates the bearish setup.`;

  const smcSummaryText = [
    `Live Spot: ${fmt(last.close)} | ATR(14): ${fmt(atr)} | 40-bar Range: ${fmt(recentRangeLow)} - ${fmt(recentRangeHigh)}`,
    `Structure: ${structureText}`,
    `Order Block: ${obText}`,
    `Liquidity: ${sweepText}`,
    `Fair Value Gap: ${fvgText}`,
  ].join('\n');

  const candlesSummaryText = candles
    .slice(-24)
    .map((c) => `${c.label} O:${fmt(c.open)} H:${fmt(c.high)} L:${fmt(c.low)} C:${fmt(c.close)}`)
    .join('\n');

  return {
    zones,
    markers: finalMarkers,
    atr: roundTo(atr, decimals),
    trend,
    smcSummaryText,
    candlesSummaryText,
    computedSignal: {
      bias,
      trend,
      confidence: rawConf,
      grade,
      entryPrice,
      stopLoss,
      takeProfit1: tp1,
      takeProfit2: tp2,
      takeProfit3: tp3,
      riskReward,
      atr: roundTo(atr, decimals),
      marketStructure: structureText,
      orderBlockZone: obText,
      liquiditySweep: sweepText,
      fvgZone: fvgText,
      rationale,
      invalidation,
      confluencePoints: confluencePoints.slice(0, 4),
      orderStyle,
    },
  };
}
