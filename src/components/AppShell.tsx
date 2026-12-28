import type { ReactNode } from 'react';
import { LayoutGrid, Layers, Code2, Settings, Plus } from 'lucide-react';
import type { AppRoute } from '../types';

interface AppShellProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onCreateProject: () => void;
  children: ReactNode;
  fullBleed?: boolean;
}

const NAV_ITEMS: Array<{
  id: 'dashboard' | 'templates' | 'builder' | 'settings';
  label: string;
  icon: typeof LayoutGrid;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'templates', label: 'Templates', icon: Layers },
  { id: 'builder', label: 'Builder', icon: Code2 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AppShell({
  route,
  onNavigate,
  onCreateProject,
  children,
  fullBleed = false,
}: AppShellProps) {
  const activeId =
    route.page === 'public'
      ? 'dashboard'
      : route.page === 'admin-payments'
        ? 'settings'
        : route.page;

  return (
    <div className="min-h-screen bg-[#09090D] text-[#F4F3F8] flex flex-col">
      {/* Desktop Top Bar (Strict 3-zone contract) & Compact Mobile Header (56px) */}
      <header className="sticky top-0 z-30 h-14 md:h-16 bg-[#09090D]/90 backdrop-blur-md border-b border-[#262634] px-4 md:px-6 flex items-center justify-between gap-4 md:gap-8">
        <button
          type="button"
          onClick={() => onNavigate({ page: 'dashboard' })}
          className="font-display text-lg md:text-xl font-extrabold tracking-tight text-[#F4F3F8] whitespace-nowrap shrink-0 hover:text-[#FACC15] transition-colors"
        >
          RAMBU PRO
        </button>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate({ page: item.id })}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'text-[#F4F3F8]'
                    : 'text-[#A6A3B8] hover:text-[#F4F3F8]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-[21px] h-[2px] bg-[#FACC15]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onCreateProject}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 md:px-4 py-2 rounded-lg bg-[#FACC15] hover:bg-[#FDE047] text-[#09090D] text-xs md:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors active:scale-[0.98]"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
            <span>New Project</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={
          fullBleed
            ? 'flex-1 pb-24 md:pb-16'
            : 'flex-1 w-full max-w-6xl mx-auto px-4 md:px-6 pt-6 md:pt-10 pb-32 md:pb-24'
        }
      >
        {children}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (64px) — 56px header + 64px footer = 120px (14.2% of 844px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#111118]/95 backdrop-blur-md border-t border-[#262634] grid grid-cols-4 items-center pb-safe"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate({ page: item.id })}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[44px] h-full flex flex-col items-center justify-center gap-1 transition-colors ${
                isActive ? 'text-[#FACC15]' : 'text-[#A6A3B8] hover:text-[#F4F3F8]'
              }`}
            >
              <Icon
                className={`w-5 h-5 ${isActive ? 'stroke-[2.25]' : 'stroke-[1.75]'}`}
                aria-hidden="true"
              />
              <span className="text-[11px] font-medium tracking-tight leading-none whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
