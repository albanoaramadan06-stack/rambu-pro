import { useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { safePublicPath } from '../utils/validation';

interface PublicAppPageProps {
  slug: string;
  onGoHome?: () => void;
}

/**
 * Fallback redirect if client-side routing lands on /p/:slug.
 * Published apps are served directly as standalone HTML by Express GET /p/:slug
 * with no iframe, no sandbox, and no RAMBU wrapper.
 */
export function PublicAppPage({ slug }: PublicAppPageProps) {
  useEffect(() => {
    window.location.replace(safePublicPath(slug));
  }, [slug]);

  return (
    <div className="min-h-screen bg-[#09090D] text-[#F4F3F8] flex items-center justify-center gap-3 p-6">
      <Loader2 className="w-5 h-5 animate-spin text-[#FACC15]" aria-hidden="true" />
      <span className="text-sm text-[#A6A3B8]">Opening published app...</span>
    </div>
  );
}
