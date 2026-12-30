import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { SiteIdentity } from '../types';

export type AppRoute =
  | '/'
  | '/daftar'
  | '/daftar/berkas'
  | '/portal'
  | '/hasil-seleksi'
  | '/admin';

interface NavbarProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute, anchor?: string) => void;
  identity?: SiteIdentity | null;
}

export function Navbar({ currentRoute, onNavigate, identity }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const logoSrc = identity?.logoUrl || '/assets/dpbi/dpbi-logo.png';
  const brandName = identity?.siteName || 'Duta Pelajar Berbudaya Indonesia';

  const handleLink = (route: AppRoute, anchor?: string) => {
    setMobileOpen(false);
    onNavigate(route, anchor);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#E4E6EC] shadow-[0_1px_10px_rgba(26,26,36,0.04)] no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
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
          <span className="hidden sm:inline">{brandName}</span>
          <span className="sm:hidden">{identity?.shortName || 'DPBI'}</span>
        </a>

        {/* Zone 2: Concise single-row navigation links */}
        <nav aria-label="Navigasi Utama" className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#4A4A5E]">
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
            href="/#tentang"
            onClick={(e) => {
              e.preventDefault();
              handleLink('/', 'tentang');
            }}
            className="whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#1A1A24]"
          >
            Tentang Program
          </a>
          <a
            href="/#tahapan"
            onClick={(e) => {
              e.preventDefault();
              handleLink('/', 'tahapan');
            }}
            className="whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#1A1A24]"
          >
            Tahapan Seleksi
          </a>
          <a
            href="/#galeri"
            onClick={(e) => {
              e.preventDefault();
              handleLink('/', 'galeri');
            }}
            className="whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#1A1A24]"
          >
            Galeri
          </a>
          <a
            href="/#faq"
            onClick={(e) => {
              e.preventDefault();
              handleLink('/', 'faq');
            }}
            className="whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#1A1A24]"
          >
            FAQ
          </a>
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
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => handleLink('/portal')}
            className={`hidden sm:inline-flex items-center justify-center px-3.5 py-2 text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              currentRoute === '/portal'
                ? 'border-[#D4A017] bg-[#FDF5E6] text-[#6E4F2A]'
                : 'border-[#E4E6EC] text-[#1A1A24] hover:bg-[#FDFBF7]'
            }`}
          >
            Login
          </button>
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
            className="lg:hidden p-2.5 text-[#1A1A24] border border-[#E4E6EC] rounded-lg hover:bg-[#FDFBF7] cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="lg:hidden bg-white border-t border-[#E4E6EC] px-4 py-4 space-y-1.5 shadow-lg">
          {[
            { label: 'Beranda', route: '/' as AppRoute },
            { label: 'Tentang Program', route: '/' as AppRoute, anchor: 'tentang' },
            { label: 'Persyaratan', route: '/' as AppRoute, anchor: 'program' },
            { label: 'Tahapan Seleksi', route: '/' as AppRoute, anchor: 'tahapan' },
            { label: 'Galeri Kegiatan', route: '/' as AppRoute, anchor: 'galeri' },
            { label: 'FAQ', route: '/' as AppRoute, anchor: 'faq' },
            { label: 'Kontak', route: '/' as AppRoute, anchor: 'kontak' },
            { label: 'Hasil Seleksi', route: '/hasil-seleksi' as AppRoute },
            { label: 'Portal Peserta (Login)', route: '/portal' as AppRoute },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => handleLink(item.route, item.anchor)}
              className="block w-full text-left px-3 py-2.5 text-sm font-medium text-[#1A1A24] rounded-lg hover:bg-[#FDFBF7]"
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
  );
}
