import { useEffect, useState } from 'react';
import { Check, LogOut } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AccountCurrency, UserProfileDoc } from '../types';
import { AuthPrompt } from './AuthPrompt';

interface SettingsViewProps {
  user: User | null;
  profile: UserProfileDoc | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onSaveProfile: (updates: {
    displayName: string;
    accountBalance: number;
    accountCurrency: AccountCurrency;
    defaultRiskPercent: number;
    preferredSession: 'London' | 'New York' | 'Asian' | 'All Sessions';
    brokerSuffix: string;
  }) => Promise<void>;
}

export function SettingsView({
  user,
  profile,
  onSignIn,
  onSignOut,
  onSaveProfile,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(profile?.displayName || user?.displayName || 'Trader');
  const [balance, setBalance] = useState(String(profile?.accountBalance || 10000));
  const [currency, setCurrency] = useState<AccountCurrency>(profile?.accountCurrency || 'USD');
  const [riskPct, setRiskPct] = useState(String(profile?.defaultRiskPercent || 1));
  const [session, setSession] = useState<'London' | 'New York' | 'Asian' | 'All Sessions'>(
    profile?.preferredSession || 'London'
  );
  const [suffix, setSuffix] = useState(profile?.brokerSuffix || '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setBalance(String(profile.accountBalance));
      setCurrency(profile.accountCurrency);
      setRiskPct(String(profile.defaultRiskPercent));
      setSession(profile.preferredSession);
      setSuffix(profile.brokerSuffix || '');
    } else if (user) {
      setDisplayName(user.displayName || 'Trader');
    }
  }, [profile, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    try {
      await onSaveProfile({
        displayName: displayName.trim().slice(0, 100) || 'Trader',
        accountBalance: Math.max(100, Math.min(100000000, Number(balance) || 10000)),
        accountCurrency: currency,
        defaultRiskPercent: Math.max(0.1, Math.min(10, Number(riskPct) || 1)),
        preferredSession: session,
        brokerSuffix: suffix.trim().slice(0, 20),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-white">Account &amp; Risk Settings</h2>
        <p className="mt-1 text-sm text-slate-400">
          Set your default account size, risk percentage, and broker symbol suffix for lot sizing and MT5 exports.
        </p>
      </div>

      {!user ? (
        <AuthPrompt
          message="Sign in with Google to save your private risk profile and sync trade defaults across sessions."
          onSignIn={onSignIn}
        />
      ) : (
        <form
          onSubmit={handleSubmit}
          className="bg-[#11161F] border border-[#222A38] rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#222A38]">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={user.photoURL || '/src/assets/images/avatar_trader_default_1798642318940.jpg'}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full object-cover border border-[#2B3548] shrink-0"
              />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate">{displayName}</div>
                <div className="text-xs text-slate-400 truncate">{user.email}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#161C28] border border-[#222A38] text-slate-300 hover:text-white cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block sm:col-span-2">
              <span className="text-xs text-slate-400">Display Name</span>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={100}
                className="mt-1 w-full bg-[#0E131B] border border-[#222A38] rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-[#D4A843]"
              />
            </label>

            <label className="block">
              <span className="text-xs text-slate-400">Account Balance</span>
              <input
                type="number"
                min="100"
                step="100"
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
                className="mt-1 w-full bg-[#0E131B] border border-[#222A38] rounded-lg px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:outline-none focus:border-[#D4A843]"
              />
            </label>

            <label className="block">
              <span className="text-xs text-slate-400">Account Currency</span>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as AccountCurrency)}
                className="mt-1 w-full bg-[#0E131B] border border-[#222A38] rounded-lg px-3 py-2 text-sm font-mono text-slate-100 focus:outline-none focus:border-[#D4A843]"
              >
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
                <option value="JPY">JPY</option>
                <option value="UGX">UGX</option>
              </select>
            </label>

            <label className="block">
              <span className="text-xs text-slate-400">Default Risk per Trade (%)</span>
              <input
                type="number"
                min="0.1"
                max="10"
                step="0.1"
                value={riskPct}
                onChange={(e) => setRiskPct(e.target.value)}
                className="mt-1 w-full bg-[#0E131B] border border-[#222A38] rounded-lg px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:outline-none focus:border-[#D4A843]"
              />
            </label>

            <label className="block">
              <span className="text-xs text-slate-400">Preferred Session</span>
              <select
                value={session}
                onChange={(e) =>
                  setSession(e.target.value as 'London' | 'New York' | 'Asian' | 'All Sessions')
                }
                className="mt-1 w-full bg-[#0E131B] border border-[#222A38] rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-[#D4A843]"
              >
                <option value="London">London</option>
                <option value="New York">New York</option>
                <option value="Asian">Asian</option>
                <option value="All Sessions">All Sessions</option>
              </select>
            </label>

            <label className="block sm:col-span-2">
              <span className="text-xs text-slate-400">MT5 Broker Symbol Suffix (optional)</span>
              <input
                placeholder="e.g. .r, m, or .pro"
                value={suffix}
                onChange={(e) => setSuffix(e.target.value)}
                maxLength={20}
                className="mt-1 w-full bg-[#0E131B] border border-[#222A38] rounded-lg px-3 py-2 text-sm font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#D4A843]"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            {saved && (
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                <Check className="w-3.5 h-3.5" />
                Saved
              </span>
            )}
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#D4A843] text-[#0B0E14] hover:bg-[#E0B857] cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
