import { useEffect, useState } from 'react';
import { Download, RefreshCw, WifiOff, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function PWAControls() {
  const [online, setOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissedInstall, setDismissedInstall] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dpbi_pwa_dismissed') === '1';
    } catch {
      return false;
    }
  });

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const dismissInstall = () => {
    setDismissedInstall(true);
    try {
      localStorage.setItem('dpbi_pwa_dismissed', '1');
    } catch {
      // ignore
    }
  };

  return (
    <>
      {!online && (
        <div
          role="status"
          className="sticky top-16 z-30 bg-[#1A1A24] text-[#F5D98F] px-4 py-2 text-xs font-medium flex items-center justify-center gap-2 border-b border-[#D4A017]/40 no-print"
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Anda sedang offline. Halaman informasi tetap dapat dibaca; perubahan formulir disimpan sementara di perangkat Anda.</span>
        </div>
      )}

      {needRefresh && (
        <div className="fixed bottom-20 lg:bottom-5 left-4 z-50 max-w-sm glass-card rounded-2xl p-4 shadow-xl border border-[#D4A017]/45 no-print">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#1A1A24]">Pembaruan Portal Tersedia</p>
              <p className="text-[11px] text-[#4A4A5E] mt-0.5">
                Versi terbaru ADMISSION DPBI siap digunakan. Muat ulang untuk menerapkan pembaruan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setNeedRefresh(false)}
              aria-label="Tutup"
              className="p-1 rounded hover:bg-black/5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => updateServiceWorker(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-[#1A1A24] rounded-lg cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#D4A017]" />
              Muat Ulang Sekarang
            </button>
          </div>
        </div>
      )}

      {installPrompt && !dismissedInstall && (
        <div className="fixed bottom-20 lg:bottom-5 right-4 z-40 max-w-xs glass-card rounded-2xl p-3.5 shadow-xl border border-[#D4A017]/45 no-print">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <img src="/assets/dpbi/dpbi-logo.png" alt="Logo DPBI" className="w-9 h-9 object-contain shrink-0" />
              <div>
                <p className="text-xs font-bold text-[#1A1A24]">Pasang ADMISSION DPBI</p>
                <p className="text-[11px] text-[#4A4A5E]">Akses cepat formulir &amp; kartu peserta dari layar utama.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissInstall}
              aria-label="Tutup"
              className="p-1 rounded hover:bg-black/5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5 text-[#6B6B7F]" />
            </button>
          </div>
          <div className="mt-2.5 flex justify-end gap-2">
            <button
              type="button"
              onClick={handleInstall}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#1A1A24] rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#D4A017]" />
              Pasang Aplikasi
            </button>
          </div>
        </div>
      )}
    </>
  );
}
