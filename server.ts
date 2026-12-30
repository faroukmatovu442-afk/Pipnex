import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { analyzeSmcStructure, type Candle } from './src/lib/smcEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL = 'gemini-helium';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const TRADE_PLAN_SCHEMA = {
  type: 'object',
  properties: {
    symbol: { type: 'string', description: 'Instrument symbol, e.g. XAUUSD or EURUSD' },
    timeframe: { type: 'string', description: 'Chart timeframe, e.g. 15m or 1H' },
    bias: { type: 'string', enum: ['LONG', 'SHORT', 'WAIT'] },
    confidence: { type: 'number', description: 'Confidence score between 0 and 100' },
    grade: { type: 'string', enum: ['A+', 'A', 'B', 'C'] },
    entryPrice: { type: 'number', description: 'Primary entry price level' },
    stopLoss: { type: 'number', description: 'Protective stop loss level' },
    takeProfit1: { type: 'number', description: 'First partial take profit target' },
    takeProfit2: { type: 'number', description: 'Second take profit target' },
    takeProfit3: { type: 'number', description: 'Extended runner target' },
    riskReward: { type: 'number', description: 'Risk to reward ratio targeting TP2' },
    marketStructure: {
      type: 'string',
      description: 'Concise structure read such as Bullish BOS after EQL sweep',
    },
    orderBlockZone: {
      type: 'string',
      description: 'Key order block price zone range',
    },
    liquiditySweep: {
      type: 'string',
      description: 'Liquidity pool swept or targeted',
    },
    fvgZone: {
      type: 'string',
      description: 'Fair value gap / imbalance zone range',
    },
    rationale: {
      type: 'string',
      description: 'Institutional SMC trade rationale in 2-4 concise sentences',
    },
    invalidation: {
      type: 'string',
      description: 'Specific price or candle-close condition that invalidates the setup',
    },
    catalysts: {
      type: 'array',
      items: { type: 'string' },
      description: '2-3 concise session or technical confluence factors',
    },
  },
  required: [
    'symbol',
    'timeframe',
    'bias',
    'confidence',
    'grade',
    'entryPrice',
    'stopLoss',
    'takeProfit1',
    'takeProfit2',
    'takeProfit3',
    'riskReward',
    'marketStructure',
    'orderBlockZone',
    'liquiditySweep',
    'fvgZone',
    'rationale',
    'invalidation',
    'catalysts',
  ],
};

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function handleGeminiError(res: Response, error: unknown, context: string) {
  const msg = error instanceof Error ? error.message : String(error);
  console.error(`[${context}] Gemini API error: ${msg}`);

  if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID') || msg.includes('401')) {
    res.status(401).json({
      error: 'Please check your GEMINI_API_KEY configuration in Settings > Secrets.',
    });
    return;
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    res.status(429).json({
      error: 'API rate limit or quota reached. Please wait a moment and try again.',
    });
    return;
  }
  res.status(502).json({
    error: `Analysis request failed: ${msg.slice(0, 200)}`,
  });
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // 1. AI Market Brain — SMC structure analysis & trade plan generation
  app.post('/api/analyze/market', async (req: Request, res: Response) => {
    const symbol = sanitizeString(req.body?.symbol, 20);
    const timeframe = sanitizeString(req.body?.timeframe, 10);
    const candlesSummary = sanitizeString(req.body?.candlesSummary, 4000);
    const smcContext = sanitizeString(req.body?.smcContext, 1500);
    const currentPrice = Number(req.body?.currentPrice);

    if (!symbol || !timeframe || !Number.isFinite(currentPrice) || currentPrice <= 0) {
      res.status(400).json({ error: 'Valid symbol, timeframe, and currentPrice are required.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Check Settings > Secrets.',
      });
      return;
    }

    try {
      const prompt = [
        `Analyze ${symbol} on the ${timeframe} timeframe using institutional Smart Money Concepts (SMC).`,
        `Current spot price: ${currentPrice}`,
        smcContext ? `Detected SMC zones:\n${smcContext}` : '',
        candlesSummary ? `Recent OHLC sequence (oldest to newest):\n${candlesSummary}` : '',
        'Return a concrete, mathematically consistent trade plan where:',
        '- For LONG: stopLoss < entryPrice < takeProfit1 < takeProfit2 < takeProfit3',
        '- For SHORT: stopLoss > entryPrice > takeProfit1 > takeProfit2 > takeProfit3',
        '- riskReward is computed accurately from abs(takeProfit2 - entryPrice) / abs(entryPrice - stopLoss), rounded to 2 decimals.',
        '- Keep all prices realistic and tight to the current price and provided OHLC levels.',
        '- Confidence (0-100) reflects actual confluence alignment, not hype.',
      ]
        .filter(Boolean)
        .join('\n\n');

      const interaction = await ai.interactions.create({
        model: MODEL,
        input: prompt,
        system_instruction:
          'You are an institutional Forex and Gold (XAUUSD) market structure analyst specializing in Smart Money Concepts (order blocks, liquidity sweeps, fair value gaps, BOS/CHoCH). Be objective, disciplined about invalidation, and never exaggerate certainty. Output strictly valid JSON matching the requested schema.',
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: TRADE_PLAN_SCHEMA,
        },
        store: false,
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Empty response received from market analysis model.' });
        return;
      }

      const parsed = JSON.parse(raw);
      res.json({ plan: parsed });
    } catch (error) {
      handleGeminiError(res, error, 'analyze/market');
    }
  });

  // 2. Trade Lens — Multimodal chart screenshot analyzer
  app.post('/api/analyze/chart', async (req: Request, res: Response) => {
    const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
    const mimeType = sanitizeString(req.body?.mimeType, 40) || 'image/jpeg';
    const pairHint = sanitizeString(req.body?.pairHint, 20);
    const timeframeHint = sanitizeString(req.body?.timeframeHint, 10);
    const notes = sanitizeString(req.body?.notes, 600);

    const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/webp']);
    if (!imageBase64 || imageBase64.length < 100) {
      res.status(400).json({ error: 'Please upload a valid chart screenshot image.' });
      return;
    }
    if (!allowedMimes.has(mimeType)) {
      res.status(400).json({ error: 'Unsupported image format. Use PNG, JPEG, or WebP.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Check Settings > Secrets.',
      });
      return;
    }

    // Strip optional data URL prefix if client sent one
    const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

    try {
      const prompt = [
        'Inspect this trading chart screenshot carefully as an institutional Forex/Gold SMC analyst.',
        'Read the symbol, timeframe, y-axis price levels, candle structure, any drawn demand/supply/order block zones, equal highs/lows, liquidity sweeps, and breaks of structure (BOS/CHoCH).',
        pairHint ? `User pair hint: ${pairHint}` : '',
        timeframeHint ? `User timeframe hint: ${timeframeHint}` : '',
        notes ? `User notes: ${notes}` : '',
        'Extract exact price levels directly from the chart axis shown in the image and build a mathematically consistent trade plan:',
        '- For LONG: stopLoss < entryPrice < takeProfit1 < takeProfit2 < takeProfit3',
        '- For SHORT: stopLoss > entryPrice > takeProfit1 > takeProfit2 > takeProfit3',
        '- Compute riskReward accurately to TP2.',
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: MODEL,
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: cleanedBase64,
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
        system_instruction:
          'You are Trade Lens, an institutional chart-reading engine for Forex and Gold traders. Carefully inspect price axes and candle wicks before outputting Entry, Stop Loss, Take Profit 1/2/3, order block zones, liquidity sweeps, and invalidation criteria. Never invent prices far outside the visible chart scale. Return strictly valid JSON matching the schema.',
        generation_config: { thinking_level: 'medium' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: TRADE_PLAN_SCHEMA,
        },
        store: false,
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Empty response received from Trade Lens analyzer.' });
        return;
      }

      const parsed = JSON.parse(raw);
      res.json({ plan: parsed });
    } catch (error) {
      handleGeminiError(res, error, 'analyze/chart');
    }
  });

  // 3. Macro Context Brief — Google Search grounded FX/Gold catalysts
  app.post('/api/market/macro', async (req: Request, res: Response) => {
    const focus = sanitizeString(req.body?.focus, 120) || 'XAUUSD Gold, DXY, EURUSD, GBPUSD, USDJPY';

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Check Settings > Secrets.',
      });
      return;
    }

    try {
      const prompt = [
        `Provide a concise institutional macro market brief for ${focus}.`,
        'Structure the response cleanly with plain headings (no code comments, no emojis):',
        '1. Indicative Market Levels (approximate latest quotes seen in search results, clearly labeled)',
        '2. Key Fundamental Drivers (US Dollar, Treasury yields, central banks, inflation/jobs)',
        '3. High-Impact Upcoming Catalysts & Risk Bias for Gold and Major FX',
        'Keep the entire brief concise, scannable, and practical for an active intraday trader.',
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: MODEL,
        input: prompt,
        system_instruction:
          'You are a concise institutional macro strategist covering Gold (XAUUSD) and G10 Forex. Summarize verified news from search results clearly without hype or guaranteed predictions.',
        tools: [{ type: 'google_search' }],
        store: false,
      });

      const sources: Array<{ url: string; title?: string }> = [];
      const seen = new Set<string>();
      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
                  seen.add(ann.url);
                  sources.push({ url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
      }

      res.json({
        brief: interaction.output_text?.trim() || 'No macro brief available.',
        sources: sources.slice(0, 8),
        generatedAt: new Date().toISOString(),
      });
    } catch (error) {
      handleGeminiError(res, error, 'market/macro');
    }
  });

  // 4. Signal Zone Pulse Scan — score multiple pairs in one structured Gemini request
  app.post('/api/signals/pulse', async (req: Request, res: Response) => {
    const snapshots = Array.isArray(req.body?.snapshots) ? req.body.snapshots.slice(0, 6) : [];
    if (!snapshots.length) {
      res.status(400).json({ error: 'Market snapshots are required to scan the Signal Zone.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Check Settings > Secrets.',
      });
      return;
    }

    const digest = snapshots
      .map((s: Record<string, unknown>) => {
        const sym = sanitizeString(s?.symbol, 16);
        const tf = sanitizeString(s?.timeframe, 10);
        const price = Number(s?.currentPrice);
        const smc = sanitizeString(s?.smcContext, 400);
        return `${sym} (${tf}) | Spot: ${Number.isFinite(price) ? price : 0}\n${smc}`;
      })
      .join('\n---\n');

    const PULSE_SCHEMA = {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ...TRADE_PLAN_SCHEMA.properties,
          session: {
            type: 'string',
            enum: ['London', 'New York', 'Asian', 'Overlap'],
          },
          orderStyle: {
            type: 'string',
            enum: ['LIMIT', 'MARKET', 'STOP'],
          },
        },
        required: [...TRADE_PLAN_SCHEMA.required, 'session', 'orderStyle'],
      },
    };

    try {
      const prompt = [
        'Scan all provided Forex, Gold, and Index SMC snapshots and return one disciplined Signal Zone trade setup per instrument.',
        'Strict math rules for every item:',
        '- For LONG: stopLoss < entryPrice < takeProfit1 < takeProfit2 < takeProfit3',
        '- For SHORT: stopLoss > entryPrice > takeProfit1 > takeProfit2 > takeProfit3',
        '- riskReward = round(abs(takeProfit2 - entryPrice) / abs(entryPrice - stopLoss), 2)',
        '- Keep Entry, Stop Loss, and Targets tightly aligned with the given spot price and SMC zone bounds.',
        '- Differentiate confidence realistically (55-89) and assign A+ only to the cleanest 1-2 setups.',
        'Snapshots:',
        digest,
      ].join('\n\n');

      const interaction = await ai.interactions.create({
        model: MODEL,
        input: prompt,
        system_instruction:
          'You are the Signal Zone scanner for an institutional Forex and Gold desk. Evaluate each instrument independently using Smart Money Concepts (order blocks, liquidity sweeps, fair value gaps, BOS) and return strictly valid JSON matching the array schema.',
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: PULSE_SCHEMA,
        },
        store: false,
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Empty response received from Signal Zone scanner.' });
        return;
      }

      const parsed = JSON.parse(raw);
      res.json({
        signals: Array.isArray(parsed) ? parsed : [],
        scannedAt: new Date().toISOString(),
      });
    } catch (error) {
      handleGeminiError(res, error, 'signals/pulse');
    }
  });

  // 5. Real Exchange OHLC Candlestick Feed & Algorithmic SMC Signal Engine
  const PAIR_META: Record<
    string,
    {
      yahooTicker: string;
      feedLabel: string;
      decimals: number;
      pipSize: number;
      session: 'London' | 'New York' | 'Asian' | 'Overlap';
      defaultTf: string;
    }
  > = {
    XAUUSD: {
      yahooTicker: 'GC=F',
      feedLabel: 'COMEX GC=F',
      decimals: 2,
      pipSize: 0.1,
      session: 'Overlap',
      defaultTf: '15m',
    },
    EURUSD: {
      yahooTicker: 'EURUSD=X',
      feedLabel: 'CCY EURUSD=X',
      decimals: 5,
      pipSize: 0.0001,
      session: 'London',
      defaultTf: '1H',
    },
    GBPUSD: {
      yahooTicker: 'GBPUSD=X',
      feedLabel: 'CCY GBPUSD=X',
      decimals: 5,
      pipSize: 0.0001,
      session: 'London',
      defaultTf: '15m',
    },
    USDJPY: {
      yahooTicker: 'JPY=X',
      feedLabel: 'CCY JPY=X',
      decimals: 3,
      pipSize: 0.01,
      session: 'Asian',
      defaultTf: '1H',
    },
    GBPJPY: {
      yahooTicker: 'GBPJPY=X',
      feedLabel: 'CCY GBPJPY=X',
      decimals: 3,
      pipSize: 0.01,
      session: 'Overlap',
      defaultTf: '30m',
    },
    US30: {
      yahooTicker: '%5EDJI',
      feedLabel: 'Index ^DJI',
      decimals: 1,
      pipSize: 1,
      session: 'New York',
      defaultTf: '15m',
    },
  };

  const TF_YAHOO: Record<string, { interval: string; range: string; aggregate4h?: boolean }> = {
    '5m': { interval: '5m', range: '5d' },
    '15m': { interval: '15m', range: '5d' },
    '30m': { interval: '30m', range: '1mo' },
    '1H': { interval: '60m', range: '1mo' },
    '4H': { interval: '60m', range: '1mo', aggregate4h: true },
    D1: { interval: '1d', range: '6mo' },
  };

  interface MarketDatasetPayload {
    symbol: string;
    timeframe: string;
    feedLabel: string;
    exchangeName: string;
    candles: Candle[];
    zones: ReturnType<typeof analyzeSmcStructure>['zones'];
    markers: ReturnType<typeof analyzeSmcStructure>['markers'];
    currentPrice: number;
    changePct: number;
    dayHigh: number;
    dayLow: number;
    atr: number;
    trend: 'Bullish' | 'Bearish' | 'Ranging';
    lastUpdatedIso: string;
    smcSummaryText: string;
    candlesSummaryText: string;
    computedSignal: ReturnType<typeof analyzeSmcStructure>['computedSignal'];
  }

  const candleCache = new Map<string, { payload: MarketDatasetPayload; expiresAt: number }>();

  async function fetchJsonWithTimeout(
    url: string,
    timeoutMs = 7000
  ): Promise<Record<string, unknown> | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const r = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      if (!r.ok) return null;
      return (await r.json()) as Record<string, unknown>;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function formatBarLabel(tsMs: number, timeframe: string): string {
    const dt = new Date(tsMs);
    if (timeframe === 'D1') {
      return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
    if (timeframe === '4H' || timeframe === '1H') {
      return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
        ' ' +
        dt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
    }
    return dt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  function aggregateTo4H(bars: Candle[], decimals: number): Candle[] {
    const round = (v: number) => Number(v.toFixed(decimals));
    const buckets = new Map<number, Candle>();
    const FOUR_HOURS = 4 * 60 * 60 * 1000;
    for (const b of bars) {
      const key = Math.floor(b.time / FOUR_HOURS) * FOUR_HOURS;
      const existing = buckets.get(key);
      if (!existing) {
        buckets.set(key, {
          time: key,
          label: formatBarLabel(key, '4H'),
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
          volume: b.volume,
        });
      } else {
        existing.high = round(Math.max(existing.high, b.high));
        existing.low = round(Math.min(existing.low, b.low));
        existing.close = round(b.close);
        existing.volume += b.volume;
      }
    }
    return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
  }

  async function fetchRealDataset(
    symbol: string,
    timeframe: string,
    force = false
  ): Promise<MarketDatasetPayload> {
    const meta = PAIR_META[symbol];
    const tfCfg = TF_YAHOO[timeframe];
    if (!meta || !tfCfg) {
      throw new Error(`Unsupported symbol (${symbol}) or timeframe (${timeframe}).`);
    }

    const cacheKey = `${symbol}_${timeframe}`;
    const cached = candleCache.get(cacheKey);
    if (!force && cached && Date.now() < cached.expiresAt) {
      return cached.payload;
    }

    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${meta.yahooTicker}?interval=${tfCfg.interval}&range=${tfCfg.range}`;
    const json = await fetchJsonWithTimeout(url);
    const result = (
      json?.chart as {
        result?: Array<{
          meta?: {
            regularMarketPrice?: number;
            regularMarketChangePercent?: number;
            regularMarketDayHigh?: number;
            regularMarketDayLow?: number;
            regularMarketTime?: number;
            exchangeName?: string;
            fullExchangeName?: string;
          };
          timestamp?: number[];
          indicators?: {
            quote?: Array<{
              open?: Array<number | null>;
              high?: Array<number | null>;
              low?: Array<number | null>;
              close?: Array<number | null>;
              volume?: Array<number | null>;
            }>;
          };
        }>;
      }
    )?.result?.[0];

    if (!result || !result.timestamp?.length || !result.indicators?.quote?.[0]) {
      throw new Error(`Live exchange feed unavailable for ${symbol} (${meta.feedLabel}).`);
    }

    const q = result.indicators.quote[0];
    const round = (v: number) => Number(v.toFixed(meta.decimals));
    let rawBars: Candle[] = [];

    for (let i = 0; i < result.timestamp.length; i += 1) {
      const o = q.open?.[i];
      const h = q.high?.[i];
      const l = q.low?.[i];
      const c = q.close?.[i];
      if (
        typeof o !== 'number' ||
        typeof h !== 'number' ||
        typeof l !== 'number' ||
        typeof c !== 'number' ||
        !Number.isFinite(o) ||
        !Number.isFinite(h) ||
        !Number.isFinite(l) ||
        !Number.isFinite(c)
      ) {
        continue;
      }
      const tsMs = result.timestamp[i] * 1000;
      const v = typeof q.volume?.[i] === 'number' && Number.isFinite(q.volume[i]) ? q.volume[i]! : 0;
      rawBars.push({
        time: tsMs,
        label: formatBarLabel(tsMs, timeframe),
        open: round(o),
        high: round(Math.max(o, h, l, c)),
        low: round(Math.min(o, h, l, c)),
        close: round(c),
        volume: v,
      });
    }

    if (tfCfg.aggregate4h) {
      rawBars = aggregateTo4H(rawBars, meta.decimals);
    }

    const candles = rawBars.slice(-100);
    if (candles.length < 15) {
      throw new Error(`Not enough live bars returned for ${symbol} ${timeframe}.`);
    }

    const lastBar = candles[candles.length - 1];
    const firstBar = candles[0];
    const m = result.meta;
    const currentPrice =
      typeof m?.regularMarketPrice === 'number' && Number.isFinite(m.regularMarketPrice)
        ? round(m.regularMarketPrice)
        : lastBar.close;

    const changePct =
      typeof m?.regularMarketChangePercent === 'number' && Number.isFinite(m.regularMarketChangePercent)
        ? Number(m.regularMarketChangePercent.toFixed(2))
        : Number((((currentPrice - firstBar.open) / firstBar.open) * 100).toFixed(2));

    const recentSlice = candles.slice(-36);
    const dayHigh =
      typeof m?.regularMarketDayHigh === 'number' && Number.isFinite(m.regularMarketDayHigh)
        ? round(m.regularMarketDayHigh)
        : Math.max(...recentSlice.map((c) => c.high));
    const dayLow =
      typeof m?.regularMarketDayLow === 'number' && Number.isFinite(m.regularMarketDayLow)
        ? round(m.regularMarketDayLow)
        : Math.min(...recentSlice.map((c) => c.low));

    const lastUpdatedIso =
      typeof m?.regularMarketTime === 'number' && Number.isFinite(m.regularMarketTime)
        ? new Date(m.regularMarketTime * 1000).toISOString()
        : new Date(lastBar.time).toISOString();

    const smc = analyzeSmcStructure(candles, symbol, timeframe, meta.decimals, meta.pipSize);

    const payload: MarketDatasetPayload = {
      symbol,
      timeframe,
      feedLabel: meta.feedLabel,
      exchangeName: m?.fullExchangeName || m?.exchangeName || meta.feedLabel,
      candles,
      zones: smc.zones,
      markers: smc.markers,
      currentPrice,
      changePct,
      dayHigh,
      dayLow,
      atr: smc.atr,
      trend: smc.trend,
      lastUpdatedIso,
      smcSummaryText: smc.smcSummaryText,
      candlesSummaryText: smc.candlesSummaryText,
      computedSignal: smc.computedSignal,
    };

    candleCache.set(cacheKey, {
      payload,
      expiresAt: Date.now() + 60 * 1000,
    });

    return payload;
  }

  app.get('/api/market/candles', async (req: Request, res: Response) => {
    const symbol = sanitizeString(req.query.symbol, 16).toUpperCase() || 'XAUUSD';
    const timeframe = sanitizeString(req.query.timeframe, 8) || '15m';
    const force = req.query.force === '1';

    try {
      const payload = await fetchRealDataset(symbol, timeframe, force);
      res.json(payload);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to load market candles.';
      console.error(`[market/candles] ${symbol} ${timeframe}: ${msg}`);
      res.status(502).json({ error: msg });
    }
  });

  app.get('/api/market/signals', async (req: Request, res: Response) => {
    const force = req.query.force === '1';
    const symbols = Object.keys(PAIR_META);

    const settled = await Promise.allSettled(
      symbols.map((sym) => fetchRealDataset(sym, PAIR_META[sym].defaultTf, force))
    );

    const signals = settled
      .map((item, idx) => {
        if (item.status !== 'fulfilled') return null;
        const ds = item.value;
        const meta = PAIR_META[ds.symbol];
        const sig = ds.computedSignal;
        return {
          id: `live_${ds.symbol}_${ds.timeframe}`,
          symbol: ds.symbol,
          timeframe: ds.timeframe,
          feedLabel: ds.feedLabel,
          currentPrice: ds.currentPrice,
          changePct: ds.changePct,
          bias: sig.bias,
          confidence: sig.confidence,
          grade: sig.grade,
          entryPrice: sig.entryPrice,
          stopLoss: sig.stopLoss,
          takeProfit1: sig.takeProfit1,
          takeProfit2: sig.takeProfit2,
          takeProfit3: sig.takeProfit3,
          riskReward: sig.riskReward,
          marketStructure: sig.marketStructure,
          orderBlockZone: sig.orderBlockZone,
          liquiditySweep: sig.liquiditySweep,
          fvgZone: sig.fvgZone,
          rationale: sig.rationale,
          invalidation: sig.invalidation,
          catalysts: sig.confluencePoints,
          smcContext: ds.smcSummaryText,
          session: meta.session,
          orderStyle: sig.orderStyle,
          sourceKind: 'live_smc' as const,
          sentAt: ds.lastUpdatedIso,
          updatedLabel: ds.lastUpdatedIso,
          key: symbols[idx],
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (signals.length === 0) {
      res.status(502).json({ error: 'Unable to reach live exchange feed for Signal Zone.' });
      return;
    }

    res.json({
      signals,
      fetchedAt: new Date().toISOString(),
    });
  });

  app.get('/api/market/quotes', async (req: Request, res: Response) => {
    const force = req.query.force === '1';
    const symbols = Object.keys(PAIR_META);
    const settled = await Promise.allSettled(
      symbols.map((sym) => fetchRealDataset(sym, '15m', force))
    );
    const quotes: Record<string, number> = {};
    for (const item of settled) {
      if (item.status === 'fulfilled') {
        quotes[item.value.symbol] = item.value.currentPrice;
      }
    }
    if (Object.keys(quotes).length === 0) {
      res.status(502).json({ error: 'Unable to reach live exchange feed for quotes.' });
      return;
    }
    res.json({ quotes, syncedAt: new Date().toISOString(), source: 'live' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const distDir = path.resolve(__dirname);
    const publicRoot = fs.existsSync(path.join(distDir, 'index.html'))
      ? distDir
      : path.resolve(__dirname, 'dist');
    app.use(express.static(publicRoot));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(publicRoot, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pipnex Desk server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
