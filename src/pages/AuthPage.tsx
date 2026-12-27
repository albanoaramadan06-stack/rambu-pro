import { useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { signInWithGoogle } from '../lib/repository';
import type { UserProfile } from '../types';

interface AuthPageProps {
  onAuthenticated: (profile: UserProfile) => void;
  onToast: (message: string, kind?: 'success' | 'error' | 'info') => void;
}

const AUTH_VISUAL = '/src/assets/images/auth_studio_visual_1798309107331.jpg';

export function AuthPage({ onAuthenticated, onToast }: AuthPageProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const handleGoogleSignIn = async () => {
    setServerError(null);
    setSubmitting(true);
    try {
      const res = await signInWithGoogle();
      if (res.error) {
        setServerError(res.error);
        return;
      }
      if (res.profile) {
        onToast(`Welcome back, ${res.profile.full_name || 'builder'}.`, 'success');
        onAuthenticated(res.profile);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090D] text-[#F4F3F8] grid grid-cols-1 lg:grid-cols-2">
      {/* Left: Google Sign-In Column */}
      <main className="flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-16 lg:py-12">
        <div className="flex items-center justify-between">
          <span className="font-display text-xl font-extrabold tracking-tight text-[#F4F3F8]">
            RAMBU PRO
          </span>
        </div>

        <div className="w-full max-w-md mx-auto py-12 lg:py-0 space-y-8">
          <div className="space-y-2.5">
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#F4F3F8]">
              Sign in to your studio
            </h1>
            <p className="text-sm sm:text-base text-[#A6A3B8] leading-relaxed">
              Build, preview, version, and publish self-contained web apps synced to your cloud
              workspace.
            </p>
          </div>

          <div className="rounded-2xl bg-[#111118] border border-[#262634] p-6 space-y-4">
            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogleSignIn}
              className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] disabled:opacity-60 text-[#09090D] text-sm font-bold inline-flex items-center justify-center gap-3 transition-colors active:scale-[0.99]"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Signing in with Google...</span>
                </>
              ) : (
                <>
                  <svg
                    className="w-4 h-4 shrink-0"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      fill="#09090D"
                      d="M21.8 12.23c0-.68-.06-1.36-.18-2.02H12v3.83h5.5a4.7 4.7 0 0 1-2.04 3.08v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.45Z"
                    />
                    <path
                      fill="#09090D"
                      d="M12 22c2.76 0 5.08-.91 6.77-2.47l-3.3-2.56c-.92.62-2.09.98-3.47.98-2.67 0-4.93-1.8-5.74-4.22H2.85v2.64A10 10 0 0 0 12 22Z"
                    />
                    <path
                      fill="#09090D"
                      d="M6.26 13.73a6 6 0 0 1 0-3.46V7.63H2.85a10 10 0 0 0 0 8.74l3.41-2.64Z"
                    />
                    <path
                      fill="#09090D"
                      d="M12 6.05c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.07 2.98 14.76 2 12 2a10 10 0 0 0-9.15 5.63l3.41 2.64C7.07 7.85 9.33 6.05 12 6.05Z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </>
              )}
            </button>

            <p className="text-xs text-[#A6A3B8] text-center leading-relaxed">
              Sign in with your Google account to save projects, version snapshots, and published
              links in Firestore.
            </p>

            {serverError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-3 text-xs text-rose-200 leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{serverError}</span>
              </div>
            )}
          </div>
        </div>

        <p className="text-xs text-[#78748C]">
          RAMBU PRO · Self-contained HTML builder with version history and instant public URLs.
        </p>
      </main>

      {/* Right: Architectural Studio Visual Column (Desktop) */}
      <aside className="hidden lg:flex relative overflow-hidden bg-[#0E0D14] border-l border-[#262634] items-end p-12">
        {!imgFailed ? (
          <img
            src={AUTH_VISUAL}
            alt="Sculpted deep violet glass ribbons lit with warm amber rim light"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 30% 35%, rgba(124,58,237,0.35), transparent 55%), radial-gradient(circle at 75% 65%, rgba(250,204,21,0.2), transparent 50%), #0E0D14',
            }}
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#09090D] via-[#09090D]/55 to-transparent"
        />
        <div className="relative z-10 max-w-md space-y-4">
          <h2 className="font-display text-3xl font-bold text-[#F4F3F8] leading-tight">
            Build live web apps straight from a prompt.
          </h2>
          <p className="text-sm text-[#D6D3E2] leading-relaxed">
            Every generation automatically saves a recoverable snapshot in Cloud Firestore so you can
            iterate across devices without losing an earlier working build.
          </p>
          <div className="flex items-center gap-2 text-xs text-[#A6A3B8] pt-1 font-mono tabular-nums">
            <span>Gemini 2.5 Pro & Flash</span>
            <span aria-hidden="true">·</span>
            <span>Cloud Firestore</span>
            <span aria-hidden="true">·</span>
            <span>Public /p/:slug</span>
          </div>
        </div>
      </aside>
    </div>
  );
}
