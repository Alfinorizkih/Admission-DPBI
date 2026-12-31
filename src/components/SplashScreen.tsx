import { useEffect, useState } from 'react';

interface SplashScreenProps {
  logoUrl?: string;
}

export function SplashScreen({ logoUrl = '/assets/dpbi/dpbi-logo.png' }: SplashScreenProps) {
  const [visible, setVisible] = useState<boolean>(() => {
    try {
      if (typeof window === 'undefined') return false;
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1' || params.get('skipSplash') === '1') return false;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
      if (sessionStorage.getItem('dpbi_splash_seen') === '1') return false;
      return true;
    } catch {
      return false;
    }
  });
  const [fadingOut, setFadingOut] = useState(false);

  const handleClose = () => {
    setFadingOut(true);
    try {
      sessionStorage.setItem('dpbi_splash_seen', '1');
    } catch {
      // ignore storage errors
    }
    setTimeout(() => setVisible(false), 320);
  };

  useEffect(() => {
    if (!visible) return;
    const t1 = setTimeout(() => {
      handleClose();
    }, 1500);
    return () => clearTimeout(t1);
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Pembuka Portal ADMISSION DPBI"
      className={`fixed inset-0 z-[80] flex flex-col items-center justify-center bg-[#FDFBF7] px-6 transition-opacity duration-300 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(212,160,23,0.14)_0%,rgba(253,251,247,1)_68%)] pointer-events-none"
      />
      <div className="relative flex flex-col items-center text-center space-y-4 animate-dpbi-splash">
        <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-white border-2 border-[#D4A017]/50 shadow-xl p-3 flex items-center justify-center">
          <img src={logoUrl} alt="Logo Resmi DPBI" className="w-full h-full object-contain" />
        </div>
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-[#B8860B]">
            Duta Pelajar Berbudaya Indonesia
          </p>
          <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-[#1A1A24]">
            ADMISSION DPBI
          </h1>
          <p className="text-sm sm:text-base font-medium text-[#6E4F2A]">
            Your Journey Begins Here.
          </p>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="mt-4 px-4 py-1.5 text-xs font-semibold text-[#6B6B7F] hover:text-[#1A1A24] rounded-lg border border-[#E4E6EC] bg-white/80 cursor-pointer"
        >
          Lewati
        </button>
      </div>
    </div>
  );
}
