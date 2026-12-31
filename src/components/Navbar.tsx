import { useState } from 'react';
import { Award, BookOpen, ChevronDown, FileCheck2, Home, Menu, User, X } from 'lucide-react';
import type { SiteIdentity } from '../types';

export type AppRoute =
  | '/'
  | '/tentang'
  | '/program'
  | '/panduan'
  | '/jadwal'
  | '/faq'
  | '/kontak'
  | '/bantuan'
  | '/kebijakan-privasi'
  | '/syarat-ketentuan'
  | '/persetujuan-orang-tua'
  | '/daftar-akun'
  | '/masuk'
  | '/lupa-kata-sandi'
  | '/daftar'
  | '/daftar/berkas'
  | '/portal'
  | '/portal/bantuan'
  | '/hasil-seleksi'
  | '/admin';

interface NavbarProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute, anchor?: string) => void;
  identity?: SiteIdentity | null;
  participantLoggedIn?: boolean;
  unreadNotificationsCount?: number;
}

export function Navbar({
  currentRoute,
  onNavigate,
  identity,
  participantLoggedIn,
  unreadNotificationsCount = 0,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const logoSrc = identity?.logoUrl || '/assets/dpbi/dpbi-logo.png';
  const brandName = identity?.siteName || 'Duta Pelajar Berbudaya Indonesia';

  const handleLink = (route: AppRoute, anchor?: string) => {
    setMobileOpen(false);
    setInfoOpen(false);
    onNavigate(route, anchor);
  };

  const isInfoActive = ['/tentang', '/program', '/panduan', '/jadwal', '/faq', '/kontak', '/bantuan'].includes(currentRoute);

  return (
    <>
      <header className="sticky top-0 z-40 glass-nav no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Zone 1: Official DPBI Logo & Brand Wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              handleLink('/');
            }}
            className="flex items-center gap-3 text-[#1A1A24] font-display text-base sm:text-lg font-bold tracking-tight whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4A017]"
          >
            <img
              src={logoSrc}
              alt="Logo Resmi Duta Pelajar Berbudaya Indonesia"
              className="w-10 h-10 object-contain shrink-0"
            />
            <span className="hidden xl:inline">{brandName}</span>
            <span className="hidden sm:inline xl:hidden">ADMISSION DPBI</span>
            <span className="sm:hidden">{identity?.shortName || 'DPBI'}</span>
          </a>

          {/* Zone 2: Concise single-row navigation links */}
          <nav aria-label="Navigasi Utama" className="hidden lg:flex items-center gap-5 text-sm font-medium text-[#4A4A5E]">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                handleLink('/');
              }}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#1A1A24] ${
                currentRoute === '/' ? 'text-[#1A1A24] font-semibold underline decoration-[#D4A017] decoration-2 underline-offset-8' : ''
              }`}
            >
              Beranda
            </a>
            <a
              href="/tentang"
              onClick={(e) => {
                e.preventDefault();
                handleLink('/tentang');
              }}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#1A1A24] ${
                currentRoute === '/tentang' ? 'text-[#1A1A24] font-semibold underline decoration-[#D4A017] decoration-2 underline-offset-8' : ''
              }`}
            >
              Tentang
            </a>
            <a
              href="/program"
              onClick={(e) => {
                e.preventDefault();
                handleLink('/program');
              }}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#1A1A24] ${
                currentRoute === '/program' ? 'text-[#1A1A24] font-semibold underline decoration-[#D4A017] decoration-2 underline-offset-8' : ''
              }`}
            >
              Program
            </a>
            <a
              href="/jadwal"
              onClick={(e) => {
                e.preventDefault();
                handleLink('/jadwal');
              }}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#1A1A24] ${
                currentRoute === '/jadwal' ? 'text-[#1A1A24] font-semibold underline decoration-[#D4A017] decoration-2 underline-offset-8' : ''
              }`}
            >
              Jadwal
            </a>
            <div
              className="relative"
              onMouseEnter={() => setInfoOpen(true)}
              onMouseLeave={() => setInfoOpen(false)}
            >
              <button
                type="button"
                onClick={() => setInfoOpen((o) => !o)}
                className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#1A1A24] cursor-pointer ${
                  isInfoActive && !['/tentang', '/program', '/jadwal'].includes(currentRoute)
                    ? 'text-[#1A1A24] font-semibold underline decoration-[#D4A017] decoration-2 underline-offset-8'
                    : ''
                }`}
              >
                <span>Panduan &amp; FAQ</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {infoOpen && (
                <div className="absolute left-0 top-full pt-2 w-56 z-50">
                  <div className="bg-white border border-[#E4E6EC] rounded-xl shadow-lg py-1.5 text-xs font-medium text-[#1A1A24]">
                    {[
                      { label: 'Panduan Pendaftaran & Berkas', route: '/panduan' as AppRoute },
                      { label: 'FAQ Lengkap (8 Kategori)', route: '/faq' as AppRoute },
                      { label: 'Pusat Bantuan & Aspirasi', route: '/bantuan' as AppRoute },
                      { label: 'Persetujuan Orang Tua / Wali', route: '/persetujuan-orang-tua' as AppRoute },
                      { label: 'Kontak Resmi Sekretariat', route: '/kontak' as AppRoute },
                    ].map((sub) => (
                      <button
                        key={sub.route}
                        type="button"
                        onClick={() => handleLink(sub.route)}
                        className={`block w-full text-left px-4 py-2.5 hover:bg-[#FDF5E6] cursor-pointer ${
                          currentRoute === sub.route ? 'bg-[#FDF5E6] font-bold text-[#6E4F2A]' : ''
                        }`}
                      >
                        {sub.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <a
              href="/hasil-seleksi"
              onClick={(e) => {
                e.preventDefault();
                handleLink('/hasil-seleksi');
              }}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#1A1A24] ${
                currentRoute === '/hasil-seleksi' ? 'text-[#1A1A24] font-semibold underline decoration-[#D4A017] decoration-2 underline-offset-8' : ''
              }`}
            >
              Hasil Seleksi
            </a>
          </nav>

          {/* Zone 3: Portal Login + Daftar Sekarang */}
          <div className="flex items-center gap-2 shrink-0">
            {participantLoggedIn ? (
              <button
                type="button"
                onClick={() => handleLink('/portal')}
                className={`hidden sm:inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  currentRoute.startsWith('/portal')
                    ? 'border-[#D4A017] bg-[#FDF5E6] text-[#6E4F2A]'
                    : 'border-[#E4E6EC] bg-white text-[#1A1A24] hover:bg-[#FDFBF7]'
                }`}
              >
                <span>Portal Saya</span>
                {unreadNotificationsCount > 0 && (
                  <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-[#D4A017] text-[#1A1A24] font-bold">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleLink('/masuk')}
                className={`hidden sm:inline-flex items-center justify-center px-3.5 py-2 text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  currentRoute === '/masuk' || currentRoute === '/portal'
                    ? 'border-[#D4A017] bg-[#FDF5E6] text-[#6E4F2A]'
                    : 'border-[#E4E6EC] bg-white/80 text-[#1A1A24] hover:bg-[#FDFBF7]'
                }`}
              >
                Masuk
              </button>
            )}
            <button
              type="button"
              onClick={() => handleLink('/daftar')}
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-[#1A1A24] hover:bg-[#2D2D3D] border border-[#D4A017]/50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4A017]"
            >
              Daftar Sekarang
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              aria-expanded={mobileOpen}
              className="lg:hidden p-2.5 text-[#1A1A24] bg-white border border-[#E4E6EC] rounded-lg hover:bg-[#FDFBF7] cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="lg:hidden bg-white border-t border-[#E4E6EC] px-4 py-4 space-y-1 shadow-xl max-h-[80vh] overflow-y-auto">
            {[
              { label: 'Beranda', route: '/' as AppRoute },
              { label: 'Tentang DPBI', route: '/tentang' as AppRoute },
              { label: 'Program Budaya & Persyaratan', route: '/program' as AppRoute },
              { label: 'Panduan Pendaftaran & Berkas', route: '/panduan' as AppRoute },
              { label: 'Jadwal Seleksi', route: '/jadwal' as AppRoute },
              { label: 'FAQ Lengkap', route: '/faq' as AppRoute },
              { label: 'Hasil Seleksi', route: '/hasil-seleksi' as AppRoute },
              { label: 'Pusat Bantuan & Live Chat', route: participantLoggedIn ? ('/portal/bantuan' as AppRoute) : ('/bantuan' as AppRoute) },
              { label: 'Kontak Resmi', route: '/kontak' as AppRoute },
              ...(participantLoggedIn
                ? [{ label: 'Dashboard Portal Saya', route: '/portal' as AppRoute }]
                : [
                    { label: 'Buat Akun Peserta', route: '/daftar-akun' as AppRoute },
                    { label: 'Masuk Portal Peserta', route: '/masuk' as AppRoute },
                  ]),
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => handleLink(item.route)}
                className={`block w-full text-left px-3 py-2.5 text-sm font-medium rounded-lg hover:bg-[#FDFBF7] ${
                  currentRoute === item.route ? 'bg-[#FDF5E6] font-bold text-[#6E4F2A]' : 'text-[#1A1A24]'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleLink('/daftar')}
              className="block w-full text-center px-4 py-3 mt-2 text-sm font-semibold text-white bg-[#1A1A24] border border-[#D4A017]/50 rounded-lg"
            >
              Daftar Sekarang
            </button>
          </div>
        )}
      </header>

      {/* Compact Mobile Bottom Dock (<15% viewport height) for non-admin routes */}
      {currentRoute !== '/admin' && (
        <nav
          aria-label="Navigasi Cepat Seluler"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white/95 backdrop-blur border-t border-[#E4E6EC] grid grid-cols-5 items-center text-[11px] font-medium text-[#4A4A5E] no-print"
        >
          <button
            type="button"
            onClick={() => handleLink('/')}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              currentRoute === '/' ? 'text-[#B8860B] font-bold' : ''
            }`}
          >
            <Home className="w-4 h-4" />
            <span>Beranda</span>
          </button>
          <button
            type="button"
            onClick={() => handleLink('/program')}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              currentRoute === '/program' ? 'text-[#B8860B] font-bold' : ''
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>Program</span>
          </button>
          <button
            type="button"
            onClick={() => handleLink('/daftar')}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              currentRoute === '/daftar' || currentRoute === '/daftar/berkas' ? 'text-[#B8860B] font-bold' : ''
            }`}
          >
            <FileCheck2 className="w-4 h-4" />
            <span>Daftar</span>
          </button>
          <button
            type="button"
            onClick={() => handleLink('/hasil-seleksi')}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              currentRoute === '/hasil-seleksi' ? 'text-[#B8860B] font-bold' : ''
            }`}
          >
            <Award className="w-4 h-4" />
            <span>Hasil</span>
          </button>
          <button
            type="button"
            onClick={() => handleLink(participantLoggedIn ? '/portal' : '/masuk')}
            className={`flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer ${
              currentRoute.startsWith('/portal') || currentRoute === '/masuk' ? 'text-[#B8860B] font-bold' : ''
            }`}
          >
            <User className="w-4 h-4" />
            <span>{participantLoggedIn ? 'Portal' : 'Masuk'}</span>
          </button>
        </nav>
      )}
    </>
  );
}
