import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type {
  AppRoute,
  AppTemplate,
  ProjectRecord,
  ToastItem,
  UserBillingRecord,
  UserProfile,
} from './types';
import { getUserBilling } from './lib/billing';
import { UpgradeProModal } from './components/UpgradeProModal';
import {
  createProject,
  deleteProject,
  duplicateProject,
  listProjects,
  signOutUser,
  subscribeToAuth,
  updateProject,
} from './lib/repository';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { ToastContainer } from './components/ToastContainer';
import { NewProjectModal } from './components/NewProjectModal';
import { DeleteProjectModal, RenameProjectModal } from './components/ConfirmModal';
import { RambuAgentWidget } from './components/RambuAgentWidget';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { TemplatesPage } from './pages/TemplatesPage';
import { BuilderPage } from './pages/BuilderPage';
import { SettingsPage } from './pages/SettingsPage';
import { AdminPaymentsPage } from './pages/AdminPaymentsPage';
import { PublicAppPage } from './pages/PublicAppPage';

function parseRoute(pathname: string): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean.startsWith('/p/')) {
    const slug = decodeURIComponent(clean.slice(3)).trim();
    if (slug) return { page: 'public', slug };
  }
  if (clean === '/templates') return { page: 'templates' };
  if (clean === '/settings') return { page: 'settings' };
  if (clean === '/admin/payments') return { page: 'admin-payments' };
  if (clean === '/builder') return { page: 'builder' };
  if (clean.startsWith('/builder/')) {
    const projectId = decodeURIComponent(clean.slice('/builder/'.length)).trim();
    return { page: 'builder', projectId: projectId || undefined };
  }
  return { page: 'dashboard' };
}

function routeToPath(route: AppRoute): string {
  switch (route.page) {
    case 'templates':
      return '/templates';
    case 'settings':
      return '/settings';
    case 'admin-payments':
      return '/admin/payments';
    case 'builder':
      return route.projectId ? `/builder/${encodeURIComponent(route.projectId)}` : '/builder';
    case 'public':
      return `/p/${encodeURIComponent(route.slug)}`;
    case 'dashboard':
    default:
      return '/';
  }
}

function StudioApp() {
  const [route, setRoute] = useState<AppRoute>(() => parseRoute(window.location.pathname));
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [billing, setBilling] = useState<UserBillingRecord | null>(null);
  const [renameTarget, setRenameTarget] = useState<ProjectRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectRecord | null>(null);
  const [lastBuilderError, setLastBuilderError] = useState<string | null>(null);

  const addToast = useCallback((message: string, kind: 'success' | 'error' | 'info' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
    setToasts([{ id, message, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigate = useCallback((next: AppRoute) => {
    const path = routeToPath(next);
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(next);
    if (next.page === 'builder' && next.projectId) {
      setActiveProjectId(next.projectId);
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  useEffect(() => {
    const handlePop = () => {
      const next = parseRoute(window.location.pathname);
      setRoute(next);
      if (next.page === 'builder' && next.projectId) {
        setActiveProjectId(next.projectId);
      }
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  // Firebase Auth readiness gate
  useEffect(() => {
    const unsubscribe = subscribeToAuth((userProfile) => {
      setProfile(userProfile);
      setAuthReady(true);
      if (!userProfile) {
        setProjects([]);
        setActiveProjectId(null);
        setBilling(null);
      }
    });
    return unsubscribe;
  }, []);

  // Load authenticated user's plan/billing metadata from /users/{uid}
  useEffect(() => {
    if (!authReady || !profile?.id) {
      setBilling(null);
      return;
    }
    let cancelled = false;
    getUserBilling(profile.id, profile.email)
      .then((rec) => {
        if (!cancelled) setBilling(rec);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authReady, profile?.id, profile?.email]);

  // Load authenticated user's projects from Cloud Firestore
  useEffect(() => {
    if (!authReady || !profile?.id) {
      setProjects([]);
      return;
    }
    let cancelled = false;
    setProjectsLoading(true);
    listProjects(profile.id)
      .then((res) => {
        if (cancelled) return;
        if (res.error) {
          addToast(res.error, 'error');
        }
        setProjects(res.projects);
        setActiveProjectId((curr) => {
          if (route.page === 'builder' && route.projectId) return route.projectId;
          if (curr && res.projects.some((p) => p.id === curr)) return curr;
          return res.projects[0]?.id ?? null;
        });
      })
      .finally(() => {
        if (!cancelled) setProjectsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, profile?.id, addToast]);

  // Public route /p/:slug opens full screen without requiring login
  if (route.page === 'public') {
    return (
      <>
        <PublicAppPage slug={route.slug} onGoHome={() => navigate({ page: 'dashboard' })} />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#09090D] text-[#F4F3F8] flex items-center justify-center gap-3">
        <Loader2 className="w-5 h-5 animate-spin text-[#FACC15]" aria-hidden="true" />
        <span className="text-sm text-[#A6A3B8]">Loading workspace...</span>
      </div>
    );
  }

  if (!profile) {
    return (
      <>
        <AuthPage
          onAuthenticated={(user) => {
            setProfile(user);
            navigate({ page: 'dashboard' });
          }}
          onToast={addToast}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const activeProject =
    (route.page === 'builder' && route.projectId
      ? projects.find((p) => p.id === route.projectId)
      : projects.find((p) => p.id === activeProjectId)) ?? null;

  const handleCreateProject = async (name: string, prompt: string) => {
    const res = await createProject({
      userId: profile.id,
      name,
      prompt,
    });
    if (res.error || !res.project) {
      addToast(res.error || 'Could not create project.', 'error');
      return;
    }
    setProjects((prev) => [res.project!, ...prev]);
    setActiveProjectId(res.project.id);
    setCreateOpen(false);
    addToast(`Created "${res.project.name}".`, 'success');
    navigate({ page: 'builder', projectId: res.project.id });
  };

  const handleUseTemplate = async (template: AppTemplate) => {
    const res = await createProject({
      userId: profile.id,
      name: template.title,
      prompt: template.prompt,
    });
    if (res.error || !res.project) {
      addToast(res.error || 'Could not open template.', 'error');
      return;
    }
    setProjects((prev) => [res.project!, ...prev]);
    setActiveProjectId(res.project.id);
    addToast(`Template "${template.title}" loaded into Builder.`, 'success');
    navigate({ page: 'builder', projectId: res.project.id });
  };

  const handleRenameConfirm = async (nextName: string) => {
    if (!renameTarget) return;
    const res = await updateProject(renameTarget.id, { name: nextName });
    setRenameTarget(null);
    if (res.error || !res.project) {
      addToast(res.error || 'Rename failed.', 'error');
      return;
    }
    setProjects((prev) => prev.map((p) => (p.id === res.project!.id ? res.project! : p)));
    addToast('Project renamed.', 'success');
  };

  const handleDuplicate = async (source: ProjectRecord) => {
    const res = await duplicateProject(source);
    if (res.error || !res.project) {
      addToast(res.error || 'Could not duplicate project.', 'error');
      return;
    }
    setProjects((prev) => [res.project!, ...prev]);
    addToast(`Duplicated "${source.name}".`, 'success');
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    const targetName = deleteTarget.name;
    setDeleteTarget(null);
    const res = await deleteProject(targetId);
    if (res.error) {
      addToast(res.error, 'error');
      return;
    }
    setProjects((prev) => {
      const remaining = prev.filter((p) => p.id !== targetId);
      if (activeProjectId === targetId) {
        setActiveProjectId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
    addToast(`Deleted "${targetName}".`, 'info');
  };

  const handleProjectUpdated = (updated: ProjectRecord) => {
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev
        .map((p) => (p.id === updated.id ? updated : p))
        .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
    });
  };

  const handleLogout = async () => {
    await signOutUser();
    setProfile(null);
    setProjects([]);
    setActiveProjectId(null);
    navigate({ page: 'dashboard' });
    addToast('Logged out.', 'info');
  };

  return (
    <>
      <AppShell
        route={route}
        onNavigate={navigate}
        onCreateProject={() => setCreateOpen(true)}
        fullBleed={route.page === 'builder'}
      >
        {route.page === 'dashboard' && (
          <DashboardPage
            userName={profile.full_name}
            projects={projects}
            loading={projectsLoading}
            onCreateProject={() => setCreateOpen(true)}
            onOpenProject={(p) => navigate({ page: 'builder', projectId: p.id })}
            onRenameRequest={(p) => setRenameTarget(p)}
            onDuplicateProject={handleDuplicate}
            onDeleteRequest={(p) => setDeleteTarget(p)}
            onUseTemplate={handleUseTemplate}
            onOpenTemplates={() => navigate({ page: 'templates' })}
          />
        )}

        {route.page === 'templates' && <TemplatesPage onUseTemplate={handleUseTemplate} />}

        {route.page === 'builder' && (
          <BuilderPage
            project={activeProject}
            profile={profile}
            billing={billing}
            onBillingUpdated={setBilling}
            onOpenUpgrade={() => setUpgradeOpen(true)}
            defaultModel={profile.default_model}
            onProjectUpdated={handleProjectUpdated}
            onBackToDashboard={() => navigate({ page: 'dashboard' })}
            onCreateProject={() => setCreateOpen(true)}
            onErrorChange={setLastBuilderError}
            onToast={addToast}
          />
        )}

        {route.page === 'settings' && (
          <SettingsPage
            profile={profile}
            billing={billing}
            onOpenUpgrade={() => setUpgradeOpen(true)}
            onOpenAdminPayments={() => navigate({ page: 'admin-payments' })}
            onProfileUpdated={setProfile}
            onLogout={handleLogout}
            onToast={addToast}
          />
        )}

        {route.page === 'admin-payments' && (
          <AdminPaymentsPage
            profile={profile}
            onBackToSettings={() => navigate({ page: 'settings' })}
            onToast={addToast}
          />
        )}
      </AppShell>

      <NewProjectModal
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onCreate={handleCreateProject}
      />
      <UpgradeProModal
        open={upgradeOpen}
        profile={profile}
        billing={billing}
        onClose={() => setUpgradeOpen(false)}
        onBillingUpdated={setBilling}
        onToast={addToast}
      />
      <RenameProjectModal
        open={Boolean(renameTarget)}
        initialName={renameTarget?.name ?? ''}
        onCancel={() => setRenameTarget(null)}
        onConfirm={handleRenameConfirm}
      />
      <DeleteProjectModal
        open={Boolean(deleteTarget)}
        projectName={deleteTarget?.name ?? ''}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <RambuAgentWidget
        profile={profile}
        billing={billing}
        route={route}
        projects={projects}
        activeProject={activeProject}
        lastError={lastBuilderError}
        onNavigate={navigate}
        onProjectCreated={(created) => {
          setProjects((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
          setActiveProjectId(created.id);
        }}
        onProjectUpdated={handleProjectUpdated}
        onProjectDeleted={(deletedId) => {
          setProjects((prev) => {
            const remaining = prev.filter((p) => p.id !== deletedId);
            if (activeProjectId === deletedId) {
              setActiveProjectId(remaining[0]?.id ?? null);
            }
            return remaining;
          });
        }}
        onBillingUpdated={setBilling}
        onOpenUpgrade={() => setUpgradeOpen(true)}
        onToast={addToast}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudioApp />
    </ErrorBoundary>
  );
}
