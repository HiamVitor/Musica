import type { User } from 'firebase/auth';
import {
  Compass,
  HardDrive,
  Heart,
  Menu,
  Youtube,
} from 'lucide-react';
import type { ActiveSection } from '../types.ts';
import type { CloudSyncStatus } from './Sidebar.tsx';

interface MobileBottomNavProps {
  activeSection: ActiveSection;
  offlineCount: number;
  offlineDownloading?: boolean;
  user: User | null;
  syncStatus: CloudSyncStatus;
  onSelectSection: (section: ActiveSection) => void;
  onOpenMenu: () => void;
}

export function MobileBottomNav({
  activeSection,
  offlineCount,
  offlineDownloading = false,
  user,
  syncStatus,
  onSelectSection,
  onOpenMenu,
}: MobileBottomNavProps) {
  const isCatalog = ['catalogo', 'generos', 'anos', 'artistas'].includes(activeSection);
  const isYoutube = activeSection === 'youtube';
  const isOffline = activeSection === 'offline';
  const isFav = activeSection === 'favoritos';
  const isOther = ['playlist', 'smart', 'recentes', 'historico'].includes(activeSection);

  const showSyncDot =
    user &&
    (syncStatus === 'pending' ||
      syncStatus === 'offline' ||
      syncStatus === 'syncing' ||
      syncStatus === 'error');

  return (
    <nav
      aria-label="Navegação inferior"
      className="fixed right-0 bottom-0 left-0 z-40 border-t border-white/[0.08] bg-[#0B0D12]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg md:hidden"
    >
      <div className="mx-auto grid h-16 max-w-lg grid-cols-5 items-stretch">
        <button
          type="button"
          onClick={() => onSelectSection('catalogo')}
          aria-current={isCatalog ? 'page' : undefined}
          className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
            isCatalog ? 'text-[#60A5FA]' : 'text-[#9CA3AF] active:text-white'
          }`}
        >
          <Compass className="h-5 w-5" />
          <span className="text-[11px] font-medium leading-none">Catálogo</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('youtube')}
          aria-current={isYoutube ? 'page' : undefined}
          className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
            isYoutube ? 'text-[#60A5FA]' : 'text-[#9CA3AF] active:text-white'
          }`}
        >
          <Youtube className="h-5 w-5" />
          <span className="text-[11px] font-medium leading-none">YouTube</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('offline')}
          aria-current={isOffline ? 'page' : undefined}
          className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
            isOffline ? 'text-[#60A5FA]' : 'text-[#9CA3AF] active:text-white'
          }`}
        >
          <div className="relative">
            <HardDrive className={`h-5 w-5 ${offlineDownloading ? 'animate-pulse' : ''}`} />
            {offlineCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-[16px] rounded-full bg-[#2563EB] px-1 text-center font-mono text-[9px] font-semibold leading-[16px] text-white tabular-nums">
                {offlineCount > 99 ? '99+' : offlineCount}
              </span>
            )}
          </div>
          <span className="text-[11px] font-medium leading-none">Offline</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('favoritos')}
          aria-current={isFav ? 'page' : undefined}
          className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
            isFav ? 'text-[#60A5FA]' : 'text-[#9CA3AF] active:text-white'
          }`}
        >
          <Heart className={`h-5 w-5 ${isFav ? 'fill-current' : ''}`} />
          <span className="text-[11px] font-medium leading-none">Favoritos</span>
        </button>

        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Abrir menu e conta"
          className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
            isOther ? 'text-[#60A5FA]' : 'text-[#9CA3AF] active:text-white'
          }`}
        >
          <div className="relative">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt=""
                className="h-5 w-5 rounded-full object-cover ring-1 ring-white/25"
                referrerPolicy="no-referrer"
              />
            ) : (
              <Menu className="h-5 w-5" />
            )}
            {showSyncDot && (
              <span
                className={`absolute -top-0.5 -right-1 h-2 w-2 rounded-full ring-2 ring-[#0B0D12] ${
                  syncStatus === 'syncing'
                    ? 'animate-pulse bg-[#60A5FA]'
                    : syncStatus === 'error'
                      ? 'bg-red-400'
                      : 'bg-amber-400'
                }`}
              />
            )}
          </div>
          <span className="text-[11px] font-medium leading-none">Menu</span>
        </button>
      </div>
    </nav>
  );
}
