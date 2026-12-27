import { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Copy,
  Pencil,
  Trash2,
  ExternalLink,
  ArrowUpRight,
  Globe,
  X,
} from 'lucide-react';
import type { AppTemplate, ProjectRecord } from '../types';
import { APP_TEMPLATES } from '../data/templates';
import { filterProjects, formatRelativeTime } from '../utils/slug';
import { safePublicPath } from '../utils/validation';

interface DashboardPageProps {
  userName: string;
  projects: ProjectRecord[];
  loading: boolean;
  onCreateProject: () => void;
  onOpenProject: (project: ProjectRecord) => void;
  onRenameRequest: (project: ProjectRecord) => void;
  onDuplicateProject: (project: ProjectRecord) => void;
  onDeleteRequest: (project: ProjectRecord) => void;
  onUseTemplate: (template: AppTemplate) => void;
  onOpenTemplates: () => void;
}

const EMPTY_CANVAS_VISUAL = '/src/assets/images/empty_canvas_visual_1798309107942.jpg';

export function DashboardPage({
  userName,
  projects,
  loading,
  onCreateProject,
  onOpenProject,
  onRenameRequest,
  onDuplicateProject,
  onDeleteRequest,
  onUseTemplate,
  onOpenTemplates,
}: DashboardPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  const filtered = useMemo(() => filterProjects(projects, searchQuery), [projects, searchQuery]);
  const publishedCount = useMemo(
    () => projects.filter((p) => p.is_published && p.slug).length,
    [projects]
  );

  return (
    <div className="space-y-10">
      {/* Header Row */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-2">
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#F4F3F8]">
            My Projects
          </h1>
          <p className="text-sm sm:text-base text-[#A6A3B8] tabular-nums">
            {userName ? `Signed in as ${userName}` : 'Your studio workspace'}
            <span aria-hidden="true"> · </span>
            {projects.length} {projects.length === 1 ? 'project' : 'projects'}
            <span aria-hidden="true"> · </span>
            {publishedCount} published
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
          <div className="relative flex-1 md:w-72">
            <Search
              className="w-4 h-4 text-[#78748C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search projects"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects..."
              className="w-full min-h-[44px] pl-10 pr-9 py-2.5 rounded-xl bg-[#111118] border border-[#262634] text-sm text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#A6A3B8] hover:text-[#F4F3F8]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Projects Grid */}
      <section aria-label="Projects list">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="rounded-2xl bg-[#111118] border border-[#262634] p-5 space-y-4 animate-pulse"
              >
                <div className="h-32 rounded-xl bg-[#181822]" />
                <div className="h-5 w-1/2 rounded bg-[#181822]" />
                <div className="h-3.5 w-3/4 rounded bg-[#181822]" />
              </div>
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="rounded-2xl bg-[#111118] border border-[#262634] overflow-hidden grid grid-cols-1 lg:grid-cols-5 items-stretch">
            <div className="lg:col-span-3 p-7 sm:p-10 flex flex-col justify-center space-y-5">
              <div className="space-y-2.5">
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F3F8]">
                  Build your first live app
                </h2>
                <p className="text-sm sm:text-base text-[#A6A3B8] max-w-lg leading-relaxed">
                  Start from a blank prompt or pick one of seven mobile-first templates below. Every
                  generation saves a full version history so you can iterate safely.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onCreateProject}
                  className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#09090D] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                  <span>Create New Project</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenTemplates}
                  className="min-h-[46px] px-5 py-2.5 rounded-xl border border-[#262634] hover:border-[#7C3AED] text-sm font-medium text-[#F4F3F8] transition-colors whitespace-nowrap"
                >
                  Browse Templates
                </button>
              </div>
            </div>
            <div className="lg:col-span-2 relative min-h-[200px] bg-[#0B0B11] overflow-hidden">
              {!imgFailed ? (
                <img
                  src={EMPTY_CANVAS_VISUAL}
                  alt="Matte black device frames lit with purple fill and yellow highlight"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="w-full h-full"
                  style={{
                    background:
                      'radial-gradient(circle at 70% 30%, rgba(250,204,21,0.18), transparent 55%), radial-gradient(circle at 25% 75%, rgba(124,58,237,0.28), transparent 60%), #0B0B11',
                  }}
                />
              )}
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl bg-[#111118] border border-[#262634] px-6 py-12 text-center space-y-3">
            <p className="font-display text-lg font-semibold text-[#F4F3F8]">
              No projects match “{searchQuery}”
            </p>
            <p className="text-sm text-[#A6A3B8]">
              Try a different keyword or clear your search filter.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="mt-2 min-h-[42px] px-4 py-2 rounded-xl border border-[#262634] text-sm font-medium text-[#F4F3F8] hover:border-[#7C3AED] transition-colors"
            >
              Clear search
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((project) => {
              const hasCode = project.code_html.trim().length > 0;
              return (
                <article
                  key={project.id}
                  className="group rounded-2xl bg-[#111118] border border-[#262634] hover:border-[#7C3AED]/70 transition-colors overflow-hidden flex flex-col"
                >
                  {/* Thumbnail Preview */}
                  <button
                    type="button"
                    onClick={() => onOpenProject(project)}
                    aria-label={`Open ${project.name}`}
                    className="relative w-full aspect-[16/9] bg-[#0B0B11] border-b border-[#262634] overflow-hidden text-left"
                  >
                    {hasCode ? (
                      <iframe
                        title={`${project.name} thumbnail`}
                        srcDoc={project.code_html}
                        sandbox=""
                        tabIndex={-1}
                        className="w-[200%] h-[200%] origin-top-left scale-50 pointer-events-none bg-white border-0"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center gap-1.5 bg-[radial-gradient(circle_at_30%_20%,rgba(124,58,237,0.18),transparent_60%)]">
                        <span className="text-xs font-medium text-[#A6A3B8]">
                          No build generated yet
                        </span>
                        <span className="text-[11px] text-[#78748C]">
                          Open builder to generate
                        </span>
                      </div>
                    )}
                  </button>

                  {/* Body */}
                  <div className="p-5 flex-1 flex flex-col gap-3">
                    <div className="space-y-1.5 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenProject(project)}
                          className="font-display text-lg font-bold text-[#F4F3F8] group-hover:text-[#FACC15] transition-colors text-left truncate"
                        >
                          {project.name}
                        </button>
                        {project.is_published && project.slug && (
                          <a
                            href={safePublicPath(project.slug)}
                            aria-label={`View published ${project.name}`}
                            className="p-1.5 rounded-lg text-[#FACC15] hover:bg-white/5 shrink-0 transition-colors"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-xs text-[#A6A3B8] font-mono tabular-nums">
                        <span>{formatRelativeTime(project.updated_at)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{project.is_published ? 'Published' : 'Draft'}</span>
                        {project.is_published && project.slug && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 truncate max-w-[110px]">
                              <Globe className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">/p/{project.slug}</span>
                            </span>
                          </>
                        )}
                      </div>

                      {project.prompt && (
                        <p className="text-xs text-[#78748C] line-clamp-2 leading-relaxed pt-1">
                          {project.prompt}
                        </p>
                      )}
                    </div>

                    {/* Card Action Row */}
                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#262634]">
                      <button
                        type="button"
                        onClick={() => onOpenProject(project)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#181822] hover:bg-[#221836] text-xs font-semibold text-[#F4F3F8] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        <span>Open</span>
                        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onRenameRequest(project)}
                          aria-label={`Rename ${project.name}`}
                          title="Rename"
                          className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[#A6A3B8] hover:text-[#F4F3F8] hover:bg-white/5 transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateProject(project)}
                          aria-label={`Duplicate ${project.name}`}
                          title="Duplicate"
                          className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[#A6A3B8] hover:text-[#F4F3F8] hover:bg-white/5 transition-colors"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRequest(project)}
                          aria-label={`Delete ${project.name}`}
                          title="Delete"
                          className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[#A6A3B8] hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Starter Templates Quick Strip */}
      <section className="space-y-4 pt-2 border-t border-[#262634]">
        <div className="flex items-center justify-between gap-4 pt-6">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F4F3F8]">
              Quick templates
            </h2>
            <p className="text-sm text-[#A6A3B8]">
              Click any starter to fill a complete mobile-first prompt in the builder.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenTemplates}
            className="min-h-[40px] px-3.5 py-2 rounded-lg text-sm font-medium text-[#A78BFA] hover:text-[#FACC15] whitespace-nowrap transition-colors"
          >
            View all
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {APP_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onUseTemplate(tpl)}
              className="group text-left rounded-xl bg-[#111118] border border-[#262634] hover:border-[#FACC15]/60 p-4 transition-colors flex flex-col gap-1.5 min-h-[88px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-base font-bold text-[#F4F3F8] group-hover:text-[#FACC15] transition-colors">
                  {tpl.title}
                </span>
                <span className="text-xs text-[#78748C] whitespace-nowrap">{tpl.category}</span>
              </div>
              <p className="text-xs text-[#A6A3B8] line-clamp-2 leading-relaxed">{tpl.summary}</p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
