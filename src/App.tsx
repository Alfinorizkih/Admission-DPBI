import { useEffect, useState } from 'react';
import { apiFetch } from './api/client';
import { AdminDashboard } from './components/AdminDashboard';
import { GraduationPage } from './components/GraduationPage';
import { type AppRoute, Navbar } from './components/Navbar';
import { ParticipantPortal } from './components/ParticipantPortal';
import { PublicPortal } from './components/PublicPortal';
import { RegistrationFlow } from './components/RegistrationFlow';

function resolveRouteFromPath(pathname: string): AppRoute {
  if (pathname.startsWith('/daftar/berkas')) return '/daftar/berkas';
  if (pathname.startsWith('/daftar')) return '/daftar';
  if (pathname.startsWith('/portal')) return '/portal';
  if (pathname.startsWith('/hasil-seleksi') || pathname.startsWith('/pengumuman/hasil')) return '/hasil-seleksi';
  if (pathname.startsWith('/admin')) return '/admin';
  return '/';
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => resolveRouteFromPath(window.location.pathname));
  const [overview, setOverview] = useState<any>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [selectedProgramSlug, setSelectedProgramSlug] = useState('dpbi-2027-nasional');

  useEffect(() => {
    const onPop = () => setRoute(resolveRouteFromPath(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = await apiFetch<any>('/api/public/overview');
        if (!active) return;
        setOverview(data);
        if (data.activeProgram?.slug) {
          setSelectedProgramSlug(data.activeProgram.slug);
        }
      } finally {
        if (active) setLoadingOverview(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const id = overview?.siteIdentity;
    if (id?.seoTitle) {
      document.title = id.seoTitle;
    }
    if (id?.faviconUrl) {
      const link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
      if (link) link.href = id.faviconUrl;
    }
  }, [overview?.siteIdentity]);

  const navigate = (nextRoute: AppRoute, anchor?: string) => {
    if (window.location.pathname !== nextRoute) {
      window.history.pushState({}, '', nextRoute);
      setRoute(nextRoute);
    }
    if (anchor) {
      setTimeout(() => {
        document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0 });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FDFBF7] text-[#1A1A24]">
      <Navbar currentRoute={route} onNavigate={navigate} identity={overview?.siteIdentity} />
      <main className="flex-1">
        {route === '/' && (
          <PublicPortal
            overview={overview}
            loading={loadingOverview}
            onNavigate={navigate}
            onSelectProgramForReg={(slug) => setSelectedProgramSlug(slug)}
          />
        )}
        {route === '/daftar' && (
          <RegistrationFlow programSlug={selectedProgramSlug} initialPhase="form" onNavigate={navigate} />
        )}
        {route === '/daftar/berkas' && (
          <RegistrationFlow programSlug={selectedProgramSlug} initialPhase="documents" onNavigate={navigate} />
        )}
        {route === '/portal' && <ParticipantPortal onNavigate={navigate} />}
        {route === '/hasil-seleksi' && (
          <GraduationPage
            onNavigate={navigate}
            activeProgramName={overview?.activeProgram?.name}
            activeBatchName={overview?.activeProgram?.batchName}
            announcementDateAt={overview?.activeProgram?.announcementDateAt}
            logoUrl={overview?.siteIdentity?.logoUrl}
          />
        )}
        {route === '/admin' && <AdminDashboard />}
      </main>
    </div>
  );
}
