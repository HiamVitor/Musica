import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  MoreVertical,
  Share,
  Smartphone,
  X,
} from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'header';
}

export function PWAInstallButton({ variant = 'sidebar' }: PWAInstallButtonProps) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));
    setIsAndroid(/android/.test(ua));
    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowGuide(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
          setIsInstalled(true);
          setDeferredPrompt(null);
          return;
        }
      } catch {
        // Fallback to manual guide if prompt fails
      }
    }
    setShowGuide(true);
  };

  const buttonClass =
    variant === 'header'
      ? 'flex h-9 items-center gap-1.5 rounded-lg border border-[#3B82F6]/45 bg-[#2563EB]/15 px-3 text-xs font-semibold text-[#60A5FA] transition-colors hover:bg-[#2563EB] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/70 whitespace-nowrap shrink-0'
      : 'flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB]/15 border border-[#3B82F6]/40 px-3 py-2 text-xs font-semibold text-[#60A5FA] transition-colors hover:bg-[#2563EB] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/70 whitespace-nowrap shrink-0';

  const label = variant === 'header' ? 'Baixar app' : isIOS ? 'Instalar no iPhone' : 'Baixar / Instalar app';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Instalar o Acervo Sonoro no seu celular ou computador"
        aria-label="Baixar e instalar o aplicativo"
        className={buttonClass}
      >
        {variant === 'header' ? (
          <Download className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <Smartphone className="h-3.5 w-3.5 shrink-0" />
        )}
        <span className={variant === 'header' ? 'hidden sm:inline' : ''}>{label}</span>
        {variant === 'header' && <span className="sm:hidden">App</span>}
      </button>

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-white/[0.12] bg-[#11141C] p-6 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="Como instalar o aplicativo"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563EB]/20 text-[#60A5FA]">
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-display text-base font-semibold text-white">
                      Instalar Acervo Sonoro
                    </h3>
                    <p className="text-[11px] text-[#9CA3AF]">
                      Use como aplicativo e ouça seus MP3 offline
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Fechar"
                  className="rounded-md p-1 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {isIOS ? (
                <ol className="space-y-2.5 text-xs leading-relaxed text-[#D1D5DB]">
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2563EB]/20 font-mono text-[11px] font-semibold text-[#60A5FA]">
                      1
                    </span>
                    <span>
                      Abra este site no <strong>Safari</strong> e toque no ícone{' '}
                      <strong className="inline-flex items-center gap-1 text-white">
                        Compartilhar <Share className="inline h-3.5 w-3.5 text-[#60A5FA]" />
                      </strong>
                      .
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2563EB]/20 font-mono text-[11px] font-semibold text-[#60A5FA]">
                      2
                    </span>
                    <span>
                      Role para baixo e toque em <strong>Adicionar à Tela de Início</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2563EB]/20 font-mono text-[11px] font-semibold text-[#60A5FA]">
                      3
                    </span>
                    <span>
                      Confirme em <strong>Adicionar</strong> para abrir direto em tela cheia.
                    </span>
                  </li>
                </ol>
              ) : isAndroid ? (
                <ol className="space-y-2.5 text-xs leading-relaxed text-[#D1D5DB]">
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2563EB]/20 font-mono text-[11px] font-semibold text-[#60A5FA]">
                      1
                    </span>
                    <span>
                      Toque no menu{' '}
                      <strong className="inline-flex items-center gap-0.5 text-white">
                        <MoreVertical className="inline h-3.5 w-3.5 text-[#60A5FA]" />
                      </strong>{' '}
                      no canto superior direito do Chrome ou Edge.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2563EB]/20 font-mono text-[11px] font-semibold text-[#60A5FA]">
                      2
                    </span>
                    <span>
                      Escolha <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2563EB]/20 font-mono text-[11px] font-semibold text-[#60A5FA]">
                      3
                    </span>
                    <span>
                      O ícone do Acervo Sonoro aparecerá junto dos seus aplicativos.
                    </span>
                  </li>
                </ol>
              ) : (
                <ol className="space-y-2.5 text-xs leading-relaxed text-[#D1D5DB]">
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2563EB]/20 font-mono text-[11px] font-semibold text-[#60A5FA]">
                      1
                    </span>
                    <span>
                      No <strong>Chrome</strong> ou <strong>Edge</strong>, clique no ícone de instalação na barra de endereço (canto direito).
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2563EB]/20 font-mono text-[11px] font-semibold text-[#60A5FA]">
                      2
                    </span>
                    <span>
                      Clique em <strong>Instalar</strong> para criar o atalho em janela própria.
                    </span>
                  </li>
                </ol>
              )}

              {isInIframe && (
                <p className="rounded-lg border border-[#3B82F6]/30 bg-[#2563EB]/10 px-3 py-2 text-[11px] leading-relaxed text-[#93C5FD]">
                  Dica: se você estiver dentro de uma pré-visualização, abra o link do app diretamente no Chrome/Safari para ativar a instalação com 1 toque.
                </p>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full rounded-lg bg-[#2563EB] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
              >
                Entendi
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
