import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { validateProjectName } from '../utils/validation';

interface RenameModalProps {
  open: boolean;
  initialName: string;
  onCancel: () => void;
  onConfirm: (nextName: string) => void;
}

export function RenameProjectModal({
  open,
  initialName,
  onCancel,
  onConfirm,
}: RenameModalProps) {
  const [value, setValue] = useState(initialName);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setValue(initialName);
      setError(null);
    }
  }, [open, initialName]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const msg = validateProjectName(value);
    if (msg) {
      setError(msg);
      return;
    }
    onConfirm(value.trim());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rename-project-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl bg-[#111118] border border-[#262634] p-6 shadow-2xl space-y-5"
      >
        <div className="flex items-center justify-between gap-4">
          <h2 id="rename-project-title" className="font-display text-xl font-bold text-[#F4F3F8]">
            Rename project
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close rename modal"
            className="p-2 rounded-lg text-[#A6A3B8] hover:text-[#F4F3F8] hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <label htmlFor="rename-input" className="block text-sm font-medium text-[#F4F3F8]">
            Project name
          </label>
          <input
            id="rename-input"
            type="text"
            autoFocus
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g. VaultPay Wallet"
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#09090D] border border-[#262634] text-sm text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
          />
          {error && <p className="text-xs text-rose-400">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-[#262634] text-sm font-medium text-[#A6A3B8] hover:text-[#F4F3F8] hover:bg-white/5 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="min-h-[42px] px-5 py-2 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#09090D] text-sm font-semibold transition-colors"
          >
            Save name
          </button>
        </div>
      </form>
    </div>
  );
}

interface DeleteModalProps {
  open: boolean;
  projectName: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteProjectModal({
  open,
  projectName,
  onCancel,
  onConfirm,
}: DeleteModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-project-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#111118] border border-[#262634] p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between gap-4">
          <h2 id="delete-project-title" className="font-display text-xl font-bold text-[#F4F3F8]">
            Delete project
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close delete confirmation"
            className="p-2 rounded-lg text-[#A6A3B8] hover:text-[#F4F3F8] hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-[#A6A3B8] leading-relaxed">
          Permanently remove <span className="text-[#F4F3F8] font-medium">{projectName}</span> along
          with its saved versions and chat history? This action cannot be undone.
        </p>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-[#262634] text-sm font-medium text-[#A6A3B8] hover:text-[#F4F3F8] hover:bg-white/5 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold transition-colors"
          >
            Delete project
          </button>
        </div>
      </div>
    </div>
  );
}
