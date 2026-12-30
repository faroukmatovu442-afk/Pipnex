import { LogIn } from 'lucide-react';

interface AuthPromptProps {
  message: string;
  onSignIn: () => void;
  busy?: boolean;
}

export function AuthPrompt({ message, onSignIn, busy = false }: AuthPromptProps) {
  return (
    <div className="bg-[#11161F] border border-[#222A38] rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="text-sm text-slate-300 leading-relaxed">{message}</div>
      <button
        type="button"
        disabled={busy}
        onClick={onSignIn}
        className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4A843] text-[#0B0E14] hover:bg-[#E0B857] transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
      >
        <LogIn className="w-3.5 h-3.5" />
        {busy ? 'Signing in...' : 'Sign in with Google'}
      </button>
    </div>
  );
}
