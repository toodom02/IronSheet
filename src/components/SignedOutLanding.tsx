import { useState } from 'react';
import { Moon, Sun, AlertCircle, Dumbbell, WifiOff } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PWAInstallButton } from './PWAInstallButton';

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
  darkMode: boolean;
  onToggleTheme: () => void;
  hasOfflineCache?: boolean;
  onOpenOfflineMode?: () => void;
}

const HERO_IMAGE = `${import.meta.env.BASE_URL}src/assets/images/gym_barbell_hero_1798818629540.jpg`;

export function SignedOutLanding({
  onSignIn,
  isSigningIn,
  notice,
  darkMode,
  onToggleTheme,
  hasOfflineCache = false,
  onOpenOfflineMode,
}: SignedOutLandingProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-[#f4f6f8] dark:bg-[#0e1116] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          IronSheet
        </span>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
        >
          {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-6 sm:py-10 lg:py-14 flex flex-col justify-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium text-[#c94112] dark:text-[#f06435] mb-3 tracking-wide">
              Google Sheets &amp; Google Drive
            </p>
            <h1 className="font-display text-[clamp(2.1rem,4.4vw,3.4rem)] font-bold leading-[1.06] tracking-[-0.025em] text-slate-950 dark:text-white mb-5 text-balance">
              Your gym spreadsheet, built for the gym floor.
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-lg mb-8">
              Sign in to connect your existing Google Sheets workout log. Browse past sessions,
              chart your lifts over time, and append each new workout straight into your table.
            </p>

            <div className="flex flex-col sm:flex-row sm:items-center flex-wrap gap-3 mb-6">
              <GoogleSignInButton
                onClick={onSignIn}
                disabled={isSigningIn}
                label={isSigningIn ? 'Signing in...' : 'Sign in with Google'}
                className="w-full sm:w-auto"
              />
              {hasOfflineCache && onOpenOfflineMode && (
                <button
                  type="button"
                  onClick={onOpenOfflineMode}
                  className="w-full sm:w-auto min-h-[48px] px-5 rounded-full border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800/60 inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <WifiOff className="w-4 h-4" />
                  Open offline log
                </button>
              )}
              <PWAInstallButton />
            </div>

            {notice && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300 max-w-lg"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            <div className="mt-10 pt-7 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-1">
                  01. Connect your sheet
                </h2>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Pick an existing workout spreadsheet from Google Drive or paste its link.
                </p>
              </div>
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-1">
                  02. Log in seconds
                </h2>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Touch-friendly steppers append each session as new rows in your sheet.
                </p>
              </div>
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-1">
                  03. Track real progress
                </h2>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Strength curves, estimated 1RM, and weekly volume read straight from your log.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="relative w-full min-h-[260px] sm:min-h-[340px] lg:min-h-[440px] rounded-2xl overflow-hidden bg-slate-900 border border-slate-200/80 dark:border-slate-800">
              {!imgFailed ? (
                <img
                  src={HERO_IMAGE}
                  alt="Matte black olympic barbell and weight plates resting on gym flooring"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full lg:h-full object-cover object-center"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 flex flex-col items-center justify-center p-8 text-center">
                  <Dumbbell className="w-12 h-12 text-slate-400 mb-3" />
                  <p className="font-display text-lg font-semibold text-white">IronSheet</p>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-5 sm:p-6">
                <p className="text-xs text-slate-200/90 leading-relaxed">
                  Direct Google Sheets access · Read and append with your permission · No separate database required
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-200/70 dark:border-slate-800/70">
        <span>IronSheet</span>
        <span>Your workout data stays in your own Google Sheet.</span>
      </footer>
    </div>
  );
}
