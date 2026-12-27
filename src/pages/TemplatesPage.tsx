import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { APP_TEMPLATES } from '../data/templates';
import type { AppTemplate } from '../types';
import { TemplatePreviewArt } from '../components/TemplatePreviewArt';

interface TemplatesPageProps {
  onUseTemplate: (template: AppTemplate) => void;
}

export function TemplatesPage({ onUseTemplate }: TemplatesPageProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(APP_TEMPLATES.map((t) => t.category)))],
    []
  );

  const visibleTemplates = useMemo(
    () =>
      selectedCategory === 'All'
        ? APP_TEMPLATES
        : APP_TEMPLATES.filter((t) => t.category === selectedCategory),
    [selectedCategory]
  );

  return (
    <div className="space-y-8">
      <div className="space-y-2.5 max-w-2xl">
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#F4F3F8]">
          Templates
        </h1>
        <p className="text-sm sm:text-base text-[#A6A3B8] leading-relaxed">
          Choose a production-ready blueprint. Selecting a template creates a project with a full
          interactive prompt ready to generate in the Builder.
        </p>
      </div>

      {/* Interactive Category Filter */}
      <div
        role="tablist"
        aria-label="Filter templates by category"
        className="flex items-center gap-1.5 overflow-x-auto pb-1"
      >
        {categories.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[40px] px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-[#221836] text-[#F4F3F8] border border-[#7C3AED]/60'
                  : 'bg-[#111118] text-[#A6A3B8] border border-[#262634] hover:text-[#F4F3F8]'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Template Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {visibleTemplates.map((tpl) => (
          <article
            key={tpl.id}
            className="rounded-2xl bg-[#111118] border border-[#262634] hover:border-[#7C3AED]/70 overflow-hidden flex flex-col transition-colors"
          >
            <TemplatePreviewArt kind={tpl.previewKind} />
            <div className="p-5 flex-1 flex flex-col gap-4">
              <div className="space-y-1.5 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-display text-xl font-bold text-[#F4F3F8]">{tpl.title}</h2>
                  <span className="text-xs text-[#78748C] whitespace-nowrap">{tpl.category}</span>
                </div>
                <p className="text-sm text-[#A6A3B8] leading-relaxed">{tpl.summary}</p>
              </div>
              <button
                type="button"
                onClick={() => onUseTemplate(tpl)}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#09090D] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <span>Use template</span>
                <ArrowRight className="w-4 h-4 stroke-[2.25]" aria-hidden="true" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
