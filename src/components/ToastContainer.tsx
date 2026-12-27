import { Check, AlertCircle, Info, X } from 'lucide-react';
import type { ToastItem } from '../types';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed bottom-20 md:bottom-6 right-4 left-4 md:left-auto z-50 flex flex-col gap-2 md:w-80 pointer-events-none"
    >
      {toasts.map((toast) => {
        const icon =
          toast.kind === 'success' ? (
            <Check className="w-4 h-4 text-[#FACC15] shrink-0" aria-hidden="true" />
          ) : toast.kind === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
          ) : (
            <Info className="w-4 h-4 text-[#A78BFA] shrink-0" aria-hidden="true" />
          );

        const borderClass =
          toast.kind === 'error'
            ? 'border-rose-500/40'
            : toast.kind === 'success'
              ? 'border-[#FACC15]/40'
              : 'border-[#7C3AED]/40';

        return (
          <div
            key={toast.id}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#181822]/95 backdrop-blur-md border ${borderClass} shadow-xl shadow-black/50 text-xs sm:text-sm text-[#F4F3F8] transition-all duration-200`}
          >
            {icon}
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="p-1 -mr-1 rounded-lg text-[#A6A3B8] hover:text-[#F4F3F8] hover:bg-white/5 transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
