import { useEffect, useState } from 'react';
import { apiFetch } from './api/client';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthPages } from './components/AuthPages';
import { GraduationPage } from './components/GraduationPage';
import { type AppRoute, Navbar } from './components/Navbar';
import { ParticipantPortal } from './components/ParticipantPortal';
import { PublicPages } from './components/PublicPages';
import { PublicPortal } from './components/PublicPortal';
import { PWAControls } from './components/PWAControls';
import { RegistrationFlow } from './components/RegistrationFlow';
import { SplashScreen } from './components/SplashScreen';
import { ToastProvider } from './components/ToastContext';

function resolveRouteFromPath(pathname: string): AppRoute {
  if (pathname.startsWith('/tentang')) return '/tentang';
  if (pathname.startsWith('/program')) return '/program';
  if (pathname.startsWith('/panduan')) return '/panduan';
  if (pathname.startsWith('/jadwal')) return '/jadwal';
  if (pathname.startsWith('/faq')) return '/faq';
  if (pathname.startsWith('/kontak')) return '/kontak';
  if (pathname.startsWith('/bantuan')) return '/bantuan';
  if (pathname.startsWith('/kebijakan-privasi')) return '/kebijakan-privasi';
  if (pathname.startsWith('/syarat-ketentuan')) return '/syarat-ketentuan';
  if (pathname.startsWith('/persetujuan-orang-tua')) return '/persetujuan-orang-tua';
  if (pathname.startsWith('/daftar-akun')) return '/daftar-akun';
  if (pathname.startsWith('/masuk')) return '/masuk';
  if (pathname.startsWith('/lupa-kata-sandi')) return '/lupa-kata-sandi';
  if (pathname.startsWith('/daftar/berkas')) return '/daftar/berkas';
  if (pathname.startsWith('/daftar')) return '/daftar';
  if (pathname.startsWith('/portal/bantuan')) return '/portal/bantuan';
  if (pathname.startsWith('/portal')) return '/portal';
  if (pathname.startsWith('/hasil-seleksi') || pathname.startsWith('/pengumuman/hasil')) return '/hasil-seleksi';
  if (pathname.startsWith('/admin')) return '/admin';
  return '/';
}

const PUBLIC_SUBPAGES: AppRoute[] = [
  '/tentang',
  '/program',
  '/panduan',
  '/jadwal',
  '/faq',
  '/kontak',
  '/bantuan',
  '/kebijakan-privasi',
  '/syarat-ketentuan',
  '/persetujuan-orang-tua',
];

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => resolveRouteFromPath(window.location.pathname));
  const [overview, setOverview] = useState<any>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [selectedProgramSlug, setSelectedProgramSlug] = useState('dpbi-2027-nasional');
  const [participantLoggedIn, setParticipantLoggedIn] = useState(false);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);

  useEffect(() => {
    const onPop = () => setRoute(resolveRouteFromPath(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const refreshAuthStatus = async () => {
    try {
      const st = await apiFetch<{ authenticated: boolean; unreadNotificationsCount: number }>('/api/public/session-status', {
        authScope: 'participant',
      });
      setParticipantLoggedIn(Boolean(st?.authenticated));
      setUnreadNotificationsCount(st?.unreadNotificationsCount || 0);
    } catch {
      setParticipantLoggedIn(false);
      setUnreadNotificationsCount(0);
    }
  };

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
    refreshAuthStatus();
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
    <ToastProvider>
      <SplashScreen />
      <div className="min-h-screen flex flex-col bg-[#FDFBF7] text-[#1A1A24]">
        <Navbar
          currentRoute={route}
          onNavigate={navigate}
          identity={overview?.siteIdentity}
          participantLoggedIn={participantLoggedIn}
          unreadNotificationsCount={unreadNotificationsCount}
        />
        <PWAControls />
        <main className="flex-1">
          {route === '/' && (
            <PublicPortal
              overview={overview}
              loading={loadingOverview}
              onNavigate={navigate}
              onSelectProgramForReg={(slug) => setSelectedProgramSlug(slug)}
            />
          )}
          {PUBLIC_SUBPAGES.includes(route) && (
            <PublicPages
              route={route}
              overview={overview}
              participantLoggedIn={participantLoggedIn}
              onNavigate={navigate}
              onSelectProgramForReg={(slug) => setSelectedProgramSlug(slug)}
            />
          )}
          {route === '/daftar-akun' && (
            <AuthPages mode="register-account" onNavigate={navigate} onAuthSuccess={refreshAuthStatus} />
          )}
          {route === '/masuk' && (
            <AuthPages mode="login" onNavigate={navigate} onAuthSuccess={refreshAuthStatus} />
          )}
          {route === '/lupa-kata-sandi' && (
            <AuthPages mode="forgot-password" onNavigate={navigate} onAuthSuccess={refreshAuthStatus} />
          )}
          {route === '/daftar' && (
            <RegistrationFlow
              programSlug={selectedProgramSlug}
              initialPhase="form"
              onNavigate={navigate}
              onAuthChanged={refreshAuthStatus}
            />
          )}
          {route === '/daftar/berkas' && (
            <RegistrationFlow
              programSlug={selectedProgramSlug}
              initialPhase="documents"
              onNavigate={navigate}
              onAuthChanged={refreshAuthStatus}
            />
          )}
          {(route === '/portal' || route === '/portal/bantuan') && (
            <ParticipantPortal
              onNavigate={navigate}
              initialTab={route === '/portal/bantuan' ? 'bantuan' : 'dashboard'}
              onAuthChanged={(loggedIn, unread) => {
                setParticipantLoggedIn(loggedIn);
                if (unread !== undefined) setUnreadNotificationsCount(unread);
              }}
            />
          )}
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
    </ToastProvider>
  );
}
