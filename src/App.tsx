import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bookmark,
  BookOpen,
  Bot,
  Globe,
  Menu,
  Radio,
  RefreshCw,
  ScanLine,
  Settings,
  Sparkles,
  X,
  LogIn,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  makeSafeId,
  OperationType,
} from './lib/firebase';
import {
  formatPrice,
  formatSignalTime,
  INSTRUMENTS,
  PAIR_LIST,
  TIMEFRAMES,
  type LiveMarketDataset,
} from './lib/marketData';
import type {
  AccountCurrency,
  AnalyzedTradePlan,
  BotStrategyDoc,
  Mt5OrderDoc,
  NavTab,
  OrderStatus,
  PlanSource,
  PlanStatus,
  SignalZoneItem,
  Timeframe,
  TradePlanDoc,
  TradingPair,
  TradingSession,
  UserProfileDoc,
  WatchlistItemDoc,
} from './types';
import { TradingChart } from './components/TradingChart';
import { TradePlanCard } from './components/TradePlanCard';
import { TradeLensView } from './components/TradeLensView';
import { Mt5HubView } from './components/Mt5HubView';
import { JournalView } from './components/JournalView';
import { MacroBriefView } from './components/MacroBriefView';
import { SettingsView } from './components/SettingsView';
import { SignalZoneView } from './components/SignalZoneView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Activity }> = [
  { id: 'terminal', label: 'Market Brain', icon: Activity },
  { id: 'signals', label: 'Signal Zone', icon: Radio },
  { id: 'lens', label: 'Trade Lens', icon: ScanLine },
  { id: 'mt5', label: 'MT5 Hub', icon: Bot },
  { id: 'journal', label: 'Journal', icon: BookOpen },
  { id: 'macro', label: 'Macro Brief', icon: Globe },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const HERO_IMG = '/src/assets/images/hero_market_desk_1798642318920.jpg';
const DEFAULT_AVATAR = '/src/assets/images/avatar_trader_default_1798642318940.jpg';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('terminal');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Auth & profile state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // User-scoped Firestore collections
  const [tradePlans, setTradePlans] = useState<TradePlanDoc[]>([]);
  const [strategies, setStrategies] = useState<BotStrategyDoc[]>([]);
  const [orders, setOrders] = useState<Mt5OrderDoc[]>([]);
  const [watchlist, setWatchlist] = useState<WatchlistItemDoc[]>([]);

  // Terminal chart & AI analyzer state
  const [symbol, setSymbol] = useState<TradingPair>('XAUUSD');
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [showOrderBlocks, setShowOrderBlocks] = useState(true);
  const [showFvg, setShowFvg] = useState(true);
  const [showLiquidity, setShowLiquidity] = useState(true);
  const [showPlanLevels, setShowPlanLevels] = useState(true);

  const [marketData, setMarketData] = useState<LiveMarketDataset | null>(null);
  const [marketLoading, setMarketLoading] = useState(true);
  const [marketError, setMarketError] = useState<string | null>(null);
  const marketReqIdRef = useRef(0);

  const [activePlan, setActivePlan] = useState<AnalyzedTradePlan | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);
  const [queuingOrder, setQueuingOrder] = useState(false);
  const [savedPlanFlag, setSavedPlanFlag] = useState(false);
  const [queuedOrderFlag, setQueuedOrderFlag] = useState(false);

  // Signal Zone state (real live SMC signals + optional Gemini AI refinement)
  const [liveSignals, setLiveSignals] = useState<SignalZoneItem[]>([]);
  const [signalsLoading, setSignalsLoading] = useState(true);
  const [signalsError, setSignalsError] = useState<string | null>(null);
  const [pulseSignals, setPulseSignals] = useState<SignalZoneItem[] | null>(null);
  const [scanningPulse, setScanningPulse] = useState(false);
  const [pulseError, setPulseError] = useState<string | null>(null);
  const [lastPulseScanAt, setLastPulseScanAt] = useState<string | null>(null);

  // Lightweight toast notification
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  const notify = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ text, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Profile loader + scoped Firestore listeners
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setProfile(null);
      setTradePlans([]);
      setStrategies([]);
      setOrders([]);
      setWatchlist([]);
      return;
    }

    const uid = user.uid;
    const profileRef = doc(db, 'users', uid, 'private', 'profile');

    getDoc(profileRef)
      .then((snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfileDoc);
        }
      })
      .catch((err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/private/profile`));

    const plansQuery = query(
      collection(db, 'tradePlans'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const unsubPlans = onSnapshot(
      plansQuery,
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TradePlanDoc, 'id'>) }));
        rows.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setTradePlans(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'tradePlans')
    );

    const stratQuery = query(
      collection(db, 'botStrategies'),
      where('ownerId', '==', uid),
      limit(30)
    );
    const unsubStrat = onSnapshot(
      stratQuery,
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BotStrategyDoc, 'id'>) }));
        rows.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setStrategies(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'botStrategies')
    );

    const ordersQuery = query(
      collection(db, 'mt5Orders'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const unsubOrders = onSnapshot(
      ordersQuery,
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Mt5OrderDoc, 'id'>) }));
        rows.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setOrders(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'mt5Orders')
    );

    const watchQuery = query(
      collection(db, 'watchlist'),
      where('ownerId', '==', uid),
      limit(20)
    );
    const unsubWatch = onSnapshot(
      watchQuery,
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WatchlistItemDoc, 'id'>) }));
        setWatchlist(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'watchlist')
    );

    return () => {
      unsubPlans();
      unsubStrat();
      unsubOrders();
      unsubWatch();
    };
  }, [authReady, user]);

  const handleSignIn = async (): Promise<User | null> => {
    setSigningIn(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const signedUser = cred.user;
      const profileRef = doc(db, 'users', signedUser.uid, 'private', 'profile');
      const existing = await getDoc(profileRef);
      if (!existing.exists()) {
        const payload = {
          uid: signedUser.uid,
          displayName: (signedUser.displayName || 'Trader').slice(0, 100),
          email: (signedUser.email || 'trader@example.com').slice(0, 200),
          photoURL: (signedUser.photoURL || '').slice(0, 500),
          accountBalance: 10000,
          accountCurrency: 'USD' as AccountCurrency,
          defaultRiskPercent: 1,
          preferredSession: 'London' as const,
          brokerSuffix: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(profileRef, payload);
      }
      notify('Signed in to Pipnex Desk.');
      return signedUser;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      notify(msg.includes('popup-closed') ? 'Sign-in cancelled.' : msg, 'err');
      return null;
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    notify('Signed out.');
  };

  const fetchMarketData = useCallback(
    async (sym: TradingPair, tf: Timeframe, force = false) => {
      const reqId = ++marketReqIdRef.current;
      setMarketLoading(true);
      setMarketError(null);
      try {
        const res = await fetch(
          `/api/market/candles?symbol=${encodeURIComponent(sym)}&timeframe=${encodeURIComponent(tf)}${
            force ? '&force=1' : ''
          }`
        );
        const data = await res.json();
        if (reqId !== marketReqIdRef.current) return;
        if (!res.ok) {
          throw new Error(data?.error || `Failed to load ${sym} ${tf} market feed.`);
        }
        setMarketData(data as LiveMarketDataset);
        if (force) {
          notify(`Refreshed ${sym} ${tf} live OHLC data.`);
        }
      } catch (err) {
        if (reqId !== marketReqIdRef.current) return;
        const msg = err instanceof Error ? err.message : `Could not load ${sym} ${tf} market feed.`;
        setMarketError(msg);
      } finally {
        if (reqId === marketReqIdRef.current) {
          setMarketLoading(false);
        }
      }
    },
    [notify]
  );

  const fetchLiveSignals = useCallback(
    async (force = false) => {
      setSignalsLoading(true);
      setSignalsError(null);
      try {
        const res = await fetch(`/api/market/signals${force ? '?force=1' : ''}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Could not load live Signal Zone setups.');
        }
        const rows = Array.isArray(data?.signals) ? (data.signals as SignalZoneItem[]) : [];
        setLiveSignals(rows);
        if (force) {
          setPulseSignals(null);
          notify(`Updated ${rows.length} live SMC signals.`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not load live Signal Zone setups.';
        setSignalsError(msg);
      } finally {
        setSignalsLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    fetchMarketData(symbol, timeframe, false);
  }, [symbol, timeframe, fetchMarketData]);

  useEffect(() => {
    fetchLiveSignals(false);
  }, [fetchLiveSignals]);

  const effectiveSignals = useMemo<SignalZoneItem[]>(() => {
    if (pulseSignals && pulseSignals.length > 0) return pulseSignals;
    return liveSignals;
  }, [pulseSignals, liveSignals]);

  const signalOfDay = useMemo(() => {
    if (!effectiveSignals.length) return null;
    return [...effectiveSignals].sort((a, b) => b.confidence - a.confidence)[0];
  }, [effectiveSignals]);

  const spec = INSTRUMENTS[symbol];
  const accountBalance = profile?.accountBalance ?? 10000;
  const accountCurrency = profile?.accountCurrency ?? 'USD';
  const defaultRiskPercent = profile?.defaultRiskPercent ?? 1;
  const brokerSuffix = profile?.brokerSuffix ?? '';

  const isPinned = useMemo(
    () => watchlist.some((item) => item.symbol === symbol),
    [watchlist, symbol]
  );

  const runMarketAnalysis = async () => {
    if (!marketData) {
      setAnalyzeError('Wait for live market candles to load before running analysis.');
      return;
    }
    setAnalyzing(true);
    setAnalyzeError(null);
    setSavedPlanFlag(false);
    setQueuedOrderFlag(false);
    try {
      const res = await fetch('/api/analyze/market', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol,
          timeframe,
          currentPrice: marketData.currentPrice,
          smcContext: marketData.smcSummaryText,
          candlesSummary: marketData.candlesSummaryText,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Market analysis failed.');
      setActivePlan({
        ...(data.plan as AnalyzedTradePlan),
        sentAt: typeof data.analyzedAt === 'string' ? data.analyzedAt : new Date().toISOString(),
      });
      setShowPlanLevels(true);
    } catch (e) {
      setAnalyzeError(e instanceof Error ? e.message : 'Market analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const runPulseScan = async () => {
    if (liveSignals.length === 0) {
      setPulseError('Live exchange signals are not loaded yet. Click Refresh Feed first.');
      return;
    }
    setScanningPulse(true);
    setPulseError(null);
    try {
      const metaBySymbol = new Map<string, SignalZoneItem>();
      for (const s of liveSignals) metaBySymbol.set(s.symbol, s);

      const res = await fetch('/api/signals/pulse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          snapshots: liveSignals.map((s) => ({
            symbol: s.symbol,
            timeframe: s.timeframe,
            currentPrice: s.currentPrice ?? s.entryPrice,
            smcContext:
              s.smcContext ||
              `${s.marketStructure}; ${s.orderBlockZone}; ${s.liquiditySweep}`,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Pulse scan failed.');
      const incoming = Array.isArray(data.signals) ? data.signals : [];
      const scannedIso = typeof data.scannedAt === 'string' ? data.scannedAt : new Date().toISOString();
      const formatted: SignalZoneItem[] = incoming.map((item: Partial<SignalZoneItem>, i: number) => {
        const symKey = String(item.symbol || 'XAUUSD');
        const base = metaBySymbol.get(symKey);
        return {
          id: `pulse_${symKey}_${Date.now()}_${i}`,
          symbol: symKey,
          timeframe: String(item.timeframe || base?.timeframe || '15m'),
          bias: item.bias === 'SHORT' || item.bias === 'WAIT' ? item.bias : 'LONG',
          confidence: Number(item.confidence) || 72,
          grade:
            item.grade === 'A+' || item.grade === 'A' || item.grade === 'B' || item.grade === 'C'
              ? item.grade
              : 'B',
          entryPrice: Number(item.entryPrice) || 0,
          stopLoss: Number(item.stopLoss) || 0,
          takeProfit1: Number(item.takeProfit1) || 0,
          takeProfit2: Number(item.takeProfit2) || 0,
          takeProfit3: item.takeProfit3 ? Number(item.takeProfit3) : undefined,
          riskReward: Number(item.riskReward) || 2,
          marketStructure: String(item.marketStructure || base?.marketStructure || 'SMC Structure'),
          orderBlockZone: String(item.orderBlockZone || base?.orderBlockZone || 'Pending zone'),
          liquiditySweep: String(item.liquiditySweep || base?.liquiditySweep || 'Range sweep'),
          fvgZone: String(item.fvgZone || base?.fvgZone || ''),
          rationale: String(item.rationale || ''),
          invalidation: String(item.invalidation || ''),
          catalysts: Array.isArray(item.catalysts) ? item.catalysts.map(String) : [],
          session:
            item.session === 'London' ||
            item.session === 'New York' ||
            item.session === 'Asian' ||
            item.session === 'Overlap'
              ? item.session
              : base?.session || 'London',
          orderStyle:
            item.orderStyle === 'MARKET' || item.orderStyle === 'STOP' ? item.orderStyle : 'LIMIT',
          sourceKind: 'ai_scan',
          sentAt: scannedIso,
          updatedLabel: 'AI Scan',
          feedLabel: base?.feedLabel,
          currentPrice: base?.currentPrice,
          changePct: base?.changePct,
          smcContext: base?.smcContext,
        };
      });
      if (formatted.length > 0) {
        setPulseSignals(formatted);
        setLastPulseScanAt(scannedIso);
        notify(`Pulse Scan refined ${formatted.length} setups from live OHLC.`);
      }
    } catch (e) {
      setPulseError(e instanceof Error ? e.message : 'Pulse scan failed.');
    } finally {
      setScanningPulse(false);
    }
  };

  const handleInspectSignalOnChart = (sig: SignalZoneItem) => {
    if (sig.symbol in INSTRUMENTS) {
      setSymbol(sig.symbol as TradingPair);
    }
    if (TIMEFRAMES.includes(sig.timeframe as Timeframe)) {
      setTimeframe(sig.timeframe as Timeframe);
    }
    setActivePlan(sig);
    setShowPlanLevels(true);
    setSavedPlanFlag(false);
    setQueuedOrderFlag(false);
    setActiveTab('terminal');
  };

  const ensureUser = async (): Promise<User | null> => {
    if (user) return user;
    return handleSignIn();
  };

  const persistTradePlan = async (
    plan: AnalyzedTradePlan,
    lotSize: number,
    riskAmount: number,
    source: PlanSource
  ): Promise<string | null> => {
    const activeUser = await ensureUser();
    if (!activeUser) return null;

    const id = makeSafeId('plan');
    const cleanSymbol = plan.symbol.toUpperCase().replace(/[^A-Z0-9./_-]/g, '').slice(0, 20) || symbol;
    const validTf = ['1m', '5m', '15m', '30m', '1H', '4H', 'D1', 'W1'].includes(plan.timeframe)
      ? plan.timeframe
      : timeframe;

    const docData = {
      ownerId: activeUser.uid,
      symbol: cleanSymbol,
      timeframe: validTf,
      source,
      bias: ['LONG', 'SHORT', 'WAIT'].includes(plan.bias) ? plan.bias : 'WAIT',
      confidence: Math.max(0, Math.min(100, Number(plan.confidence) || 0)),
      grade: ['A+', 'A', 'B', 'C'].includes(plan.grade) ? plan.grade : 'B',
      entryPrice: Math.max(0, Math.min(1000000, Number(plan.entryPrice) || 0)),
      stopLoss: Math.max(0, Math.min(1000000, Number(plan.stopLoss) || 0)),
      takeProfit1: Math.max(0, Math.min(1000000, Number(plan.takeProfit1) || 0)),
      takeProfit2: Math.max(0, Math.min(1000000, Number(plan.takeProfit2) || 0)),
      riskReward: Math.max(0, Math.min(100, Number(plan.riskReward) || 0)),
      marketStructure: String(plan.marketStructure || 'Market Structure Read').slice(0, 180),
      orderBlockZone: String(plan.orderBlockZone || 'N/A').slice(0, 180),
      liquiditySweep: String(plan.liquiditySweep || 'N/A').slice(0, 180),
      fvgZone: String(plan.fvgZone || '').slice(0, 180),
      rationale: String(plan.rationale || '').slice(0, 1200),
      invalidation: String(plan.invalidation || '').slice(0, 400),
      lotSize: Math.max(0, Math.min(1000, Number(lotSize) || 0.01)),
      riskAmount: Math.max(0, Math.min(10000000, Number(riskAmount) || 0)),
      status: 'active',
      notes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'tradePlans', id), docData);
      notify(`Saved ${cleanSymbol} trade plan to Journal.`);
      return id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `tradePlans/${id}`);
    }
  };

  const queueMt5Order = async (
    plan: AnalyzedTradePlan,
    lotSize: number,
    riskAmount: number,
    riskPct: number,
    source: PlanSource
  ) => {
    const planId = await persistTradePlan(plan, lotSize, riskAmount, source);
    if (!planId || !auth.currentUser) return;

    const orderId = makeSafeId('mt5');
    const side = plan.bias === 'SHORT' ? 'SELL' : 'BUY';
    const orderData = {
      ownerId: auth.currentUser.uid,
      planId,
      symbol: plan.symbol.toUpperCase().replace(/[^A-Z0-9./_-]/g, '').slice(0, 20) || symbol,
      side,
      orderType: 'LIMIT',
      entryPrice: Math.max(0, Math.min(1000000, Number(plan.entryPrice) || 0)),
      stopLoss: Math.max(0, Math.min(1000000, Number(plan.stopLoss) || 0)),
      takeProfit1: Math.max(0, Math.min(1000000, Number(plan.takeProfit1) || 0)),
      takeProfit2: Math.max(0, Math.min(1000000, Number(plan.takeProfit2) || 0)),
      lotSize: Math.max(0.01, Math.min(500, Number(lotSize) || 0.01)),
      riskPercent: Math.max(0.1, Math.min(10, Number(riskPct) || 1)),
      magicNumber: 202612,
      status: 'queued',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'mt5Orders', orderId), orderData);
      notify(`Queued ${orderData.side} ${orderData.symbol} (${orderData.lotSize} lots) for MT5.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `mt5Orders/${orderId}`);
    }
  };

  const toggleWatchlistPin = async () => {
    const activeUser = await ensureUser();
    if (!activeUser) return;

    const existing = watchlist.find((w) => w.symbol === symbol);
    try {
      if (existing) {
        await deleteDoc(doc(db, 'watchlist', existing.id));
        notify(`Removed ${symbol} from watchlist.`);
      } else {
        const id = makeSafeId('watch');
        await setDoc(doc(db, 'watchlist', id), {
          ownerId: activeUser.uid,
          symbol,
          alertPrice: marketData?.currentPrice ?? 0,
          alertDirection: 'NONE',
          notes: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        notify(`Pinned ${symbol} to watchlist.`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'watchlist');
    }
  };

  const handleCreateStrategy = async (input: {
    name: string;
    symbol: TradingPair;
    timeframe: Timeframe;
    riskPercent: number;
    maxDailyDrawdown: number;
    minConfidence: number;
    maxOpenPositions: number;
    breakEvenAtTp1: boolean;
    sessions: TradingSession[];
  }) => {
    const activeUser = await ensureUser();
    if (!activeUser) return;
    const id = makeSafeId('strat');
    try {
      await setDoc(doc(db, 'botStrategies', id), {
        ownerId: activeUser.uid,
        name: input.name,
        symbol: input.symbol,
        timeframe: input.timeframe,
        riskPercent: input.riskPercent,
        maxDailyDrawdown: input.maxDailyDrawdown,
        minConfidence: input.minConfidence,
        maxOpenPositions: input.maxOpenPositions,
        breakEvenAtTp1: input.breakEvenAtTp1,
        sessions: input.sessions,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      notify(`Strategy "${input.name}" created.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `botStrategies/${id}`);
    }
  };

  const handleToggleStrategy = async (strategy: BotStrategyDoc) => {
    const next = strategy.status === 'active' ? 'paused' : 'active';
    try {
      await updateDoc(doc(db, 'botStrategies', strategy.id), {
        status: next,
        updatedAt: serverTimestamp(),
      });
      notify(`${strategy.name} ${next === 'active' ? 'resumed' : 'paused'}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `botStrategies/${strategy.id}`);
    }
  };

  const handleDeleteStrategy = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'botStrategies', id));
      notify('Strategy removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `botStrategies/${id}`);
    }
  };

  const handleUpdateOrderStatus = async (order: Mt5OrderDoc, next: OrderStatus) => {
    try {
      await updateDoc(doc(db, 'mt5Orders', order.id), {
        status: next,
        updatedAt: serverTimestamp(),
      });
      notify(`Order updated to ${next}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `mt5Orders/${order.id}`);
    }
  };

  const handleDeleteOrder = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'mt5Orders', id));
      notify('Order deleted.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `mt5Orders/${id}`);
    }
  };

  const handleUpdatePlan = async (plan: TradePlanDoc, status: PlanStatus, notes: string) => {
    try {
      await updateDoc(doc(db, 'tradePlans', plan.id), {
        status,
        notes: notes.slice(0, 1000),
        updatedAt: serverTimestamp(),
      });
      notify(`Updated ${plan.symbol} plan.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tradePlans/${plan.id}`);
    }
  };

  const handleDeletePlan = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'tradePlans', id));
      notify('Trade plan deleted.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `tradePlans/${id}`);
    }
  };

  const handleSaveProfile = async (updates: {
    displayName: string;
    accountBalance: number;
    accountCurrency: AccountCurrency;
    defaultRiskPercent: number;
    preferredSession: 'London' | 'New York' | 'Asian' | 'All Sessions';
    brokerSuffix: string;
  }) => {
    if (!user) return;
    const ref = doc(db, 'users', user.uid, 'private', 'profile');
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          ...updates,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          uid: user.uid,
          email: (user.email || 'trader@example.com').slice(0, 200),
          photoURL: (user.photoURL || '').slice(0, 500),
          ...updates,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      const fresh = await getDoc(ref);
      if (fresh.exists()) setProfile(fresh.data() as UserProfileDoc);
      notify('Risk settings saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/private/profile`);
    }
  };

  const currentTabTitle =
    NAV_ITEMS.find((item) => item.id === activeTab)?.label || 'Market Brain';

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[232px] lg:flex-col lg:shrink-0 bg-[#0E1219] border-r border-[#1F2736] sticky top-0 h-screen">
        <div className="px-5 h-16 flex items-center border-b border-[#1F2736]">
          <button
            type="button"
            onClick={() => setActiveTab('terminal')}
            className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Pipnex Desk
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#171E2B] text-white'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-[#141A25]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#D4A843]' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Pinned Watchlist shortcut */}
        {watchlist.length > 0 && (
          <div className="px-4 py-3 border-t border-[#1F2736]">
            <div className="text-[11px] font-medium text-slate-500 mb-2">Watchlist</div>
            <div className="flex flex-wrap gap-1.5">
              {watchlist.slice(0, 6).map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    if (w.symbol in INSTRUMENTS) {
                      setSymbol(w.symbol as TradingPair);
                      setActivePlan(null);
                      setActiveTab('terminal');
                    }
                  }}
                  className="px-2 py-1 text-[11px] font-mono rounded bg-[#141A25] border border-[#222A38] text-slate-300 hover:text-white hover:border-[#D4A843]/60 cursor-pointer"
                >
                  {w.symbol}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Account block */}
        <div className="p-3 border-t border-[#1F2736] space-y-2.5">
          <PWAInstallButton />
          {user ? (
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="w-full flex items-center gap-3 px-2.5 py-2 rounded-lg hover:bg-[#141A25] transition-colors cursor-pointer text-left"
            >
              <img
                src={user.photoURL || DEFAULT_AVATAR}
                alt={user.displayName || 'Trader'}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover border border-[#2B3548] shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-100 truncate">
                  {profile?.displayName || user.displayName || 'Trader'}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                  {accountBalance.toLocaleString()} {accountCurrency}
                </div>
              </div>
            </button>
          ) : (
            <button
              type="button"
              disabled={signingIn}
              onClick={handleSignIn}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold rounded-lg bg-[#D4A843] text-[#0B0E14] hover:bg-[#E0B857] transition-colors cursor-pointer disabled:opacity-60"
            >
              <LogIn className="w-3.5 h-3.5" />
              {signingIn ? 'Signing in...' : 'Sign in'}
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-[80vw] bg-[#0E1219] border-r border-[#1F2736] h-full flex flex-col p-4">
            <div className="flex items-center justify-between pb-4 border-b border-[#1F2736]">
              <span className="text-base font-bold text-white">Pipnex Desk</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg ${
                      active ? 'bg-[#171E2B] text-white' : 'text-slate-400'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-[#D4A843]' : ''}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="space-y-2.5 pt-3 border-t border-[#1F2736]">
              <PWAInstallButton />
              {!user && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleSignIn();
                  }}
                  className="w-full py-2.5 text-xs font-semibold rounded-lg bg-[#D4A843] text-[#0B0E14]"
                >
                  Sign in with Google
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean 1-row Top Bar */}
        <header className="h-16 px-4 sm:px-6 border-b border-[#1F2736] bg-[#0B0E14]/95 backdrop-blur-sm sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-2 text-slate-300 hover:text-white cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-500 hidden sm:inline">Workspace</span>
              <span aria-hidden="true" className="text-slate-600 hidden sm:inline">/</span>
              <span className="font-semibold text-white truncate">{currentTabTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeTab === 'terminal' ? (
              <button
                type="button"
                disabled={analyzing || marketLoading || !marketData}
                onClick={runMarketAnalysis}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4A843] text-[#0B0E14] hover:bg-[#E0B857] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {analyzing ? 'Analyzing...' : `Analyze ${symbol}`}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('lens')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#161C28] border border-[#2B3548] text-slate-100 hover:border-[#D4A843]/60 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ScanLine className="w-3.5 h-3.5 text-[#D4A843]" />
                Scan Chart
              </button>
            )}
          </div>
        </header>

        {/* Active View Viewport */}
        <main className="flex-1 px-4 sm:px-6 py-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'terminal' && (
            <div className="space-y-6">
              {/* Atmospheric Desk Banner */}
              <div className="relative rounded-xl overflow-hidden border border-[#222A38] bg-[#11161F]">
                <img
                  src={HERO_IMG}
                  alt="Institutional trading desk overlooking skyline"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-35"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#0B0E14] via-[#0B0E14]/90 to-[#0B0E14]/45" />
                <div className="relative px-6 py-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
                  <div className="max-w-xl">
                    <div className="text-xs text-[#D4A843] font-medium">
                      Forex &amp; Gold Market Analysis
                    </div>
                    <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-white [text-wrap:balance]">
                      Institutional structure reads, scored trade plans, and MT5 execution prep.
                    </h1>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveTab('signals')}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#161C28]/90 border border-[#2B3548] text-slate-100 hover:border-[#D4A843]/60 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Open Signal Zone
                    </button>
                    <button
                      type="button"
                      disabled={analyzing || marketLoading || !marketData}
                      onClick={runMarketAnalysis}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4A843] text-[#0B0E14] hover:bg-[#E0B857] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      {analyzing ? 'Analyzing...' : 'Generate Trade Plan'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Signal of the Day Quick Strip */}
              {signalOfDay && (
                <div className="bg-[#11161F] border border-[#263042] rounded-xl px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                    <span className="font-medium text-[#D4A843]">Signal of the Day</span>
                    <span className="font-semibold text-white">
                      {signalOfDay.symbol} {signalOfDay.timeframe}
                    </span>
                    <span
                      className={`font-mono font-semibold ${
                        signalOfDay.bias === 'LONG'
                          ? 'text-emerald-400'
                          : signalOfDay.bias === 'SHORT'
                          ? 'text-red-400'
                          : 'text-amber-300'
                      }`}
                    >
                      {signalOfDay.bias === 'LONG'
                        ? `BUY ${signalOfDay.orderStyle}`
                        : signalOfDay.bias === 'SHORT'
                        ? `SELL ${signalOfDay.orderStyle}`
                        : 'WAIT'}
                    </span>
                    <span className="text-slate-400 font-mono tabular-nums">
                      Entry <strong className="text-slate-100">{formatPrice(signalOfDay.entryPrice, signalOfDay.symbol)}</strong>
                    </span>
                    <span className="text-slate-400 font-mono tabular-nums">
                      SL <strong className="text-red-400">{formatPrice(signalOfDay.stopLoss, signalOfDay.symbol)}</strong>
                    </span>
                    <span className="text-slate-400 font-mono tabular-nums">
                      TP2 <strong className="text-emerald-400">{formatPrice(signalOfDay.takeProfit2, signalOfDay.symbol)}</strong>
                    </span>
                    <span className="text-slate-400 font-mono tabular-nums">
                      {Math.round(signalOfDay.confidence)}% · Grade {signalOfDay.grade}
                    </span>
                    {(() => {
                      const t = formatSignalTime(
                        signalOfDay.sentAt || signalOfDay.updatedLabel,
                        signalOfDay.updatedLabel
                      );
                      return (
                        <span className="text-slate-400 font-mono tabular-nums">
                          Sent <strong className="text-slate-200">{t.dateTimeText}</strong>
                          {t.relative ? ` (${t.relative})` : ''}
                        </span>
                      );
                    })()}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleInspectSignalOnChart(signalOfDay)}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#161C28] border border-[#222A38] text-slate-200 hover:border-[#D4A843]/60 cursor-pointer whitespace-nowrap"
                    >
                      Plot Levels
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('signals')}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#D4A843]/15 border border-[#D4A843]/50 text-[#E6C26B] hover:bg-[#D4A843]/25 cursor-pointer whitespace-nowrap"
                    >
                      View All Signals
                    </button>
                  </div>
                </div>
              )}

              {/* Pair & Timeframe Toolbar */}
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#11161F] border border-[#222A38] rounded-lg">
                  {PAIR_LIST.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setSymbol(p);
                        setActivePlan(null);
                        setAnalyzeError(null);
                        setSavedPlanFlag(false);
                        setQueuedOrderFlag(false);
                      }}
                      className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        symbol === p
                          ? 'bg-[#1D2533] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-[#11161F] border border-[#222A38] rounded-lg">
                    {TIMEFRAMES.map((tf) => (
                      <button
                        key={tf}
                        type="button"
                        onClick={() => {
                          setTimeframe(tf);
                          setActivePlan(null);
                          setAnalyzeError(null);
                        }}
                        className={`px-2.5 py-1.5 text-xs font-mono rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          timeframe === tf
                            ? 'bg-[#1D2533] text-[#D4A843]'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {tf}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={marketLoading || signalsLoading}
                    onClick={() => {
                      fetchMarketData(symbol, timeframe, true);
                      fetchLiveSignals(true);
                    }}
                    title="Refresh live exchange OHLC data and SMC signals"
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg bg-[#11161F] border border-[#222A38] text-slate-300 hover:text-white cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-[#D4A843] ${marketLoading || signalsLoading ? 'animate-spin' : ''}`} />
                    {marketLoading || signalsLoading ? 'Refreshing...' : 'Refresh Live Feed'}
                  </button>

                  <button
                    type="button"
                    onClick={toggleWatchlistPin}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                      isPinned
                        ? 'bg-[#D4A843]/15 border-[#D4A843]/60 text-amber-200'
                        : 'bg-[#11161F] border-[#222A38] text-slate-300 hover:text-white'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    {isPinned ? 'Pinned' : 'Watchlist'}
                  </button>
                </div>
              </div>

              {/* Instrument summary strip (unboxed typographic hierarchy) */}
              <div className="flex flex-wrap items-baseline justify-between gap-4 px-1">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  {marketData && marketData.symbol === symbol ? (
                    <>
                      <span className="text-2xl font-mono font-semibold tabular-nums text-white">
                        {formatPrice(marketData.currentPrice, symbol)}
                      </span>
                      <span
                        className={`text-xs font-mono font-medium tabular-nums ${
                          marketData.changePct >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {marketData.changePct >= 0 ? '+' : ''}
                        {marketData.changePct.toFixed(2)}%
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="text-xs text-slate-400">
                        {marketData.feedLabel}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="text-xs font-mono tabular-nums text-slate-400">
                        H {formatPrice(marketData.dayHigh, symbol)} / L {formatPrice(marketData.dayLow, symbol)}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="text-xs font-mono tabular-nums text-slate-400">
                        ATR(14) {formatPrice(marketData.atr, symbol)}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span
                        className={`text-xs font-medium ${
                          marketData.trend === 'Bullish'
                            ? 'text-emerald-400'
                            : marketData.trend === 'Bearish'
                            ? 'text-red-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {marketData.trend}
                      </span>
                    </>
                  ) : marketLoading ? (
                    <div className="h-7 w-72 bg-[#1B2331] rounded animate-pulse" />
                  ) : (
                    <span className="text-xs text-slate-400">{spec.name} · {spec.feedLabel}</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-1.5 text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showOrderBlocks}
                      onChange={(e) => setShowOrderBlocks(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    Order Blocks
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showFvg}
                      onChange={(e) => setShowFvg(e.target.checked)}
                      className="accent-[#D4A843]"
                    />
                    FVG
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showLiquidity}
                      onChange={(e) => setShowLiquidity(e.target.checked)}
                      className="accent-slate-300"
                    />
                    Sweeps &amp; BOS
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showPlanLevels}
                      onChange={(e) => setShowPlanLevels(e.target.checked)}
                      className="accent-[#D4A843]"
                    />
                    Trade Levels
                  </label>
                </div>
              </div>

              {/* Split Terminal: Chart + AI Trade Plan */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
                <div className="xl:col-span-7 bg-[#0E131B] border border-[#222A38] rounded-xl overflow-hidden min-h-[430px] flex flex-col">
                  {marketLoading && (!marketData || marketData.symbol !== symbol || marketData.timeframe !== timeframe) ? (
                    <div className="flex-1 flex flex-col justify-between p-5 gap-4">
                      <div className="h-4 w-52 bg-[#1B2331] rounded animate-pulse" />
                      <div className="flex-1 bg-[#141B27] rounded-lg animate-pulse" />
                    </div>
                  ) : marketError && (!marketData || marketData.symbol !== symbol || marketData.timeframe !== timeframe) ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3">
                      <div className="text-sm font-medium text-red-300">Unable to load live chart data</div>
                      <div className="text-xs text-slate-400 max-w-sm">{marketError}</div>
                      <button
                        type="button"
                        onClick={() => fetchMarketData(symbol, timeframe, true)}
                        className="mt-1 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1A2230] border border-[#2B3548] text-slate-100 hover:border-[#D4A843]/60 cursor-pointer"
                      >
                        Retry Live Feed
                      </button>
                    </div>
                  ) : marketData ? (
                    <TradingChart
                      symbol={symbol}
                      timeframe={timeframe}
                      feedLabel={marketData.feedLabel}
                      lastUpdatedIso={marketData.lastUpdatedIso}
                      candles={marketData.candles}
                      zones={marketData.zones}
                      markers={marketData.markers}
                      activePlan={activePlan}
                      showOrderBlocks={showOrderBlocks}
                      showFvg={showFvg}
                      showLiquidity={showLiquidity}
                      showPlanLevels={showPlanLevels}
                    />
                  ) : null}
                </div>

                <div className="xl:col-span-5 flex flex-col">
                  {analyzeError && (
                    <div className="mb-3 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                      {analyzeError}
                    </div>
                  )}

                  {analyzing ? (
                    <div className="bg-[#11161F] border border-[#222A38] rounded-xl p-6 space-y-4 flex-1">
                      <div className="text-xs text-slate-400">
                        Evaluating order blocks, liquidity sweeps, and R:R on {symbol} {timeframe}...
                      </div>
                      <div className="h-6 w-40 bg-[#1B2331] rounded animate-pulse" />
                      <div className="grid grid-cols-3 gap-3">
                        <div className="h-14 bg-[#1B2331] rounded animate-pulse" />
                        <div className="h-14 bg-[#1B2331] rounded animate-pulse" />
                        <div className="h-14 bg-[#1B2331] rounded animate-pulse" />
                      </div>
                      <div className="h-24 bg-[#1B2331] rounded animate-pulse" />
                    </div>
                  ) : activePlan ? (
                    <TradePlanCard
                      plan={activePlan}
                      accountBalance={accountBalance}
                      defaultRiskPercent={defaultRiskPercent}
                      accountCurrency={accountCurrency}
                      saving={savingPlan}
                      queuing={queuingOrder}
                      savedFlag={savedPlanFlag}
                      queuedFlag={queuedOrderFlag}
                      onSavePlan={async (plan, lot, risk) => {
                        setSavingPlan(true);
                        try {
                          const id = await persistTradePlan(plan, lot, risk, 'market_brain');
                          if (id) setSavedPlanFlag(true);
                        } finally {
                          setSavingPlan(false);
                        }
                      }}
                      onQueueMt5={async (plan, lot, risk, riskPct) => {
                        setQueuingOrder(true);
                        try {
                          await queueMt5Order(plan, lot, risk, riskPct, 'market_brain');
                          setQueuedOrderFlag(true);
                        } finally {
                          setQueuingOrder(false);
                        }
                      }}
                    />
                  ) : marketLoading && (!marketData || marketData.symbol !== symbol) ? (
                    <div className="bg-[#11161F] border border-[#222A38] rounded-xl p-6 flex-1 space-y-4">
                      <div className="h-5 w-44 bg-[#1B2331] rounded animate-pulse" />
                      <div className="space-y-3 pt-2">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <div key={i} className="h-8 bg-[#1B2331] rounded animate-pulse" />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="bg-[#11161F] border border-[#222A38] rounded-xl p-6 flex-1 flex flex-col justify-between gap-6">
                      <div className="space-y-4">
                        <div>
                          <h3 className="text-base font-semibold text-white">
                            SMC Structure Summary
                          </h3>
                          <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                            {marketData
                              ? `Computed from ${marketData.candles.length} live ${marketData.feedLabel} bars (${timeframe}). Run Market Brain for a scored entry, stop loss, and target plan.`
                              : `Waiting for live ${spec.feedLabel} candles for ${symbol} (${timeframe}).`}
                          </p>
                        </div>

                        {marketData && (
                          <div className="divide-y divide-[#1F2736] text-xs">
                            {marketData.zones.map((z) => (
                              <div key={z.id} className="py-2.5 flex items-center justify-between gap-4">
                                <span className="text-slate-400">{z.label}</span>
                                <span className="font-mono tabular-nums text-slate-200">
                                  {formatPrice(z.priceLow, symbol)} – {formatPrice(z.priceHigh, symbol)}
                                </span>
                              </div>
                            ))}
                            {marketData.markers.map((m) => (
                              <div key={m.id} className="py-2.5 flex items-center justify-between gap-4">
                                <span className="text-slate-400">{m.label}</span>
                                <span className="font-mono tabular-nums text-[#D4A843]">
                                  {formatPrice(m.price, symbol)}
                                </span>
                              </div>
                            ))}
                            <div className="py-2.5 flex items-center justify-between gap-4">
                              <span className="text-slate-400">Range (High / Low)</span>
                              <span className="font-mono tabular-nums text-slate-200">
                                {formatPrice(marketData.dayLow, symbol)} – {formatPrice(marketData.dayHigh, symbol)}
                              </span>
                            </div>
                            <div className="py-2.5 flex items-center justify-between gap-4">
                              <span className="text-slate-400">ATR(14) · Bias</span>
                              <span className="font-mono tabular-nums text-slate-200">
                                {formatPrice(marketData.atr, symbol)} · {marketData.trend}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={analyzing || marketLoading || !marketData}
                        onClick={runMarketAnalysis}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#D4A843] text-[#0B0E14] hover:bg-[#E0B857] transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <Sparkles className="w-4 h-4" />
                        Analyze {symbol} Setup
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Recent Signals Ledger */}
              <div className="bg-[#11161F] border border-[#222A38] rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#222A38] flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Recent Saved Setups</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('journal')}
                    className="text-xs text-[#D4A843] hover:text-[#E0B857] cursor-pointer"
                  >
                    Open Journal
                  </button>
                </div>
                {tradePlans.length === 0 ? (
                  <div className="px-5 py-8 text-center text-xs text-slate-500">
                    {user
                      ? 'Your saved Market Brain and Trade Lens setups will appear here.'
                      : 'Sign in and save a trade plan to build your personal signal log.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[#222A38] text-left text-slate-400">
                          <th className="px-5 py-2.5 font-medium">Instrument</th>
                          <th className="px-4 py-2.5 font-medium">Bias</th>
                          <th className="px-4 py-2.5 font-medium text-right">Entry</th>
                          <th className="px-4 py-2.5 font-medium text-right">SL</th>
                          <th className="px-4 py-2.5 font-medium text-right">TP2</th>
                          <th className="px-4 py-2.5 font-medium text-right">Conf.</th>
                          <th className="px-4 py-2.5 font-medium text-right">Sent</th>
                          <th className="px-5 py-2.5 font-medium text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1D2432] font-mono tabular-nums">
                        {tradePlans.slice(0, 5).map((p) => {
                          const t = formatSignalTime(
                            p.createdAt ? p.createdAt.toDate().toISOString() : undefined
                          );
                          return (
                          <tr key={p.id} className="hover:bg-[#161C28]/40">
                            <td className="px-5 py-3 font-sans font-medium text-slate-100">
                              {p.symbol}{' '}
                              <span className="text-slate-500 font-normal">· {p.timeframe}</span>
                            </td>
                            <td
                              className={`px-4 py-3 font-medium ${
                                p.bias === 'LONG'
                                  ? 'text-emerald-400'
                                  : p.bias === 'SHORT'
                                  ? 'text-red-400'
                                  : 'text-amber-300'
                              }`}
                            >
                              {p.bias}
                            </td>
                            <td className="px-4 py-3 text-right text-[#D4A843]">
                              {formatPrice(p.entryPrice, p.symbol)}
                            </td>
                            <td className="px-4 py-3 text-right text-red-400">
                              {formatPrice(p.stopLoss, p.symbol)}
                            </td>
                            <td className="px-4 py-3 text-right text-emerald-400">
                              {formatPrice(p.takeProfit2, p.symbol)}
                            </td>
                            <td className="px-4 py-3 text-right text-slate-300">
                              {Math.round(p.confidence)}%
                            </td>
                            <td className="px-4 py-3 text-right text-slate-400 whitespace-nowrap">
                              {t.dateTimeText}
                            </td>
                            <td className="px-5 py-3 text-right font-sans text-slate-400 capitalize">
                              {p.status.replace('_', ' ')}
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
          )}

          {activeTab === 'signals' && (
            <SignalZoneView
              signals={effectiveSignals}
              loading={signalsLoading}
              loadError={signalsError}
              scanning={scanningPulse}
              scanError={pulseError}
              lastScannedAt={lastPulseScanAt}
              accountBalance={accountBalance}
              defaultRiskPercent={defaultRiskPercent}
              accountCurrency={accountCurrency}
              onRetryLoad={() => fetchLiveSignals(true)}
              onScanPulse={runPulseScan}
              onInspectOnChart={handleInspectSignalOnChart}
              onSaveSignal={async (plan, lot, risk) => {
                await persistTradePlan(plan, lot, risk, 'market_brain');
              }}
              onQueueSignal={async (plan, lot, risk, riskPct) => {
                await queueMt5Order(plan, lot, risk, riskPct, 'market_brain');
              }}
            />
          )}

          {activeTab === 'lens' && (
            <TradeLensView
              accountBalance={accountBalance}
              defaultRiskPercent={defaultRiskPercent}
              accountCurrency={accountCurrency}
              onSavePlan={async (plan, lot, risk, source) => {
                await persistTradePlan(plan, lot, risk, source);
              }}
              onQueueMt5={queueMt5Order}
            />
          )}

          {activeTab === 'mt5' && (
            <Mt5HubView
              isAuthenticated={Boolean(user)}
              onSignIn={handleSignIn}
              brokerSuffix={brokerSuffix}
              strategies={strategies}
              orders={orders}
              onCreateStrategy={handleCreateStrategy}
              onToggleStrategy={handleToggleStrategy}
              onDeleteStrategy={handleDeleteStrategy}
              onUpdateOrderStatus={handleUpdateOrderStatus}
              onDeleteOrder={handleDeleteOrder}
            />
          )}

          {activeTab === 'journal' && (
            <JournalView
              isAuthenticated={Boolean(user)}
              onSignIn={handleSignIn}
              plans={tradePlans}
              onUpdatePlan={handleUpdatePlan}
              onDeletePlan={handleDeletePlan}
            />
          )}

          {activeTab === 'macro' && <MacroBriefView />}

          {activeTab === 'settings' && (
            <SettingsView
              user={user}
              profile={profile}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              onSaveProfile={handleSaveProfile}
            />
          )}
        </main>
      </div>

      {/* Offline Connectivity Notice */}
      <OfflineIndicator />

      {/* Subtle Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg border text-xs font-medium shadow-lg ${
            toast.tone === 'err'
              ? 'bg-[#2A1416] border-red-500/40 text-red-200'
              : 'bg-[#141E22] border-emerald-500/40 text-emerald-200'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

