import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  className?: string;
}

export function PWAInstallButton({ className = '' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg bg-[#141A25] border border-[#2B3548] text-slate-200 hover:text-white hover:border-[#D4A843]/60 transition-colors cursor-pointer whitespace-nowrap ${className}`}
      >
        <Download className="w-3.5 h-3.5 text-[#D4A843] shrink-0" />
        <span>{isIOS ? 'Install on iOS' : 'Install App'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-[#11161F] border border-[#2A3346] p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-white">Install Pipnex Desk</h3>
                <p className="mt-1 text-xs text-slate-400">
                  Add Pipnex Desk to your phone or desktop for full-screen standalone access.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close install instructions"
                onClick={() => setShowGuide(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
                <li>Open Pipnex Desk in <strong className="text-white">Safari</strong>.</li>
                <li>Tap the <strong className="text-white">Share</strong> button in the toolbar.</li>
                <li>Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.</li>
              </ol>
            ) : (
              <ol className="space-y-2 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
                <li>Open the published app directly in Chrome, Edge, or your mobile browser.</li>
                <li>Click the <strong className="text-white">Install</strong> icon in the address bar (or open the browser menu and tap <strong className="text-white">Install app / Add to Home screen</strong>).</li>
                <li>Confirm to launch Pipnex Desk like a standalone app.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2 text-xs font-semibold rounded-lg bg-[#D4A843] text-[#0B0E14] hover:bg-[#E0B857] transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
