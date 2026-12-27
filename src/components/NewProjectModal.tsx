import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { APP_TEMPLATES } from '../data/templates';
import { validateProjectName } from '../utils/validation';

interface NewProjectModalProps {
  open: boolean;
  onCancel: () => void;
  onCreate: (name: string, prompt: string) => Promise<void>;
}

export function NewProjectModal({ open, onCancel, onCreate }: NewProjectModalProps) {
  const [name, setName] = useState('');
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setName('');
      setPrompt('');
      setError(null);
      setSubmitting(false);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = validateProjectName(name);
    if (msg) {
      setError(msg);
      return;
    }
    setSubmitting(true);
    try {
      await onCreate(name.trim(), prompt.trim());
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-project-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#111118] border border-[#262634] p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-4">
          <h2 id="create-project-title" className="font-display text-xl font-bold text-[#F4F3F8]">
            Create new project
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close new project modal"
            className="p-2 rounded-lg text-[#A6A3B8] hover:text-[#F4F3F8] hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <label htmlFor="new-project-name" className="block text-sm font-medium text-[#F4F3F8]">
            Project name
          </label>
          <input
            id="new-project-name"
            type="text"
            autoFocus
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g. SignalRoom Chat"
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#09090D] border border-[#262634] text-sm text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
          />
          {error && <p className="text-xs text-rose-400">{error}</p>}
        </div>

        <div className="space-y-2">
          <span className="block text-sm font-medium text-[#F4F3F8]">
            Quick start template (optional)
          </span>
          <div className="flex flex-wrap gap-2">
            {APP_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  if (!name.trim()) setName(tpl.title);
                  setPrompt(tpl.prompt);
                  setError(null);
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#262634] bg-[#181822] hover:border-[#7C3AED] text-xs font-medium text-[#F4F3F8] whitespace-nowrap transition-colors"
              >
                {tpl.title}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <label htmlFor="new-project-prompt" className="block text-sm font-medium text-[#F4F3F8]">
            Starting prompt (optional)
          </label>
          <textarea
            id="new-project-prompt"
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe screens, tabs, color palette, and interactive features..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#09090D] border border-[#262634] text-sm text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none resize-none leading-relaxed"
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-[#262634] text-sm font-medium text-[#A6A3B8] hover:text-[#F4F3F8] hover:bg-white/5 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] disabled:opacity-60 text-[#09090D] text-sm font-semibold transition-colors"
          >
            {submitting ? 'Creating...' : 'Create project'}
          </button>
        </div>
      </form>
    </div>
  );
}
