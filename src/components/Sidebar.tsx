import { useRef } from 'react';
import type { User } from 'firebase/auth';
import {
  Calendar,
  Clock,
  Cloud,
  CloudOff,
  Disc3,
  FolderKanban,
  HardDrive,
  Heart,
  History,
  ListMusic,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Sparkles,
  Upload,
  Users,
  X,
  Youtube,
} from 'lucide-react';
import type { ActiveSection, Playlist } from '../types.ts';
import type { SmartPlaylistDef } from '../utils/smartPlaylists.ts';
import {
  ACCENT_THEMES,
  applyAccentTheme,
  type AccentThemeId,
} from '../utils/accentTheme.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'pending' | 'offline' | 'error';

interface SidebarProps {
  activeSection: ActiveSection;
  activePlaylistId: string | null;
  activeSmartId: string | null;
  smartPlaylists: SmartPlaylistDef[];
  playlists: Playlist[];
  favoritesCount: number;
  recentCount: number;
  historyCount: number;
  offlineCount: number;
  offlineCloudExtraCount?: number;
  accentTheme: AccentThemeId;
  onChangeAccentTheme: (id: AccentThemeId) => void;
  isOpenMobile: boolean;
  user: User | null;
  syncStatus: CloudSyncStatus;
  onManualSync?: () => void;
  onOpenMobile?: () => void;
  onCloseMobile: () => void;
  onNavigate: (section: ActiveSection) => void;
  onSelectPlaylist: (playlistId: string) => void;
  onSelectSmartPlaylist: (smartId: string) => void;
  onOpenCreatePlaylist: () => void;
  onImportPlaylistJson: (file: File) => void;
  onSignInGoogle: () => void;
  onSignOut: () => void;
}

const EXPLORE_ITEMS: Array<{ id: ActiveSection; label: string; icon: typeof Disc3 }> = [
  { id: 'catalogo', label: 'Catálogo', icon: Disc3 },
  { id: 'youtube', label: 'YouTube', icon: Youtube },
  { id: 'generos', label: 'Por Gênero', icon: FolderKanban },
  { id: 'anos', label: 'Por Ano', icon: Calendar },
  { id: 'artistas', label: 'Por Artista', icon: Users },
];

export function Sidebar({
  activeSection,
  activePlaylistId,
  activeSmartId,
  smartPlaylists,
  playlists,
  favoritesCount,
  recentCount,
  historyCount,
  offlineCount,
  offlineCloudExtraCount = 0,
  accentTheme,
  onChangeAccentTheme,
  isOpenMobile,
  user,
  syncStatus,
  onManualSync,
  onOpenMobile,
  onCloseMobile,
  onNavigate,
  onSelectPlaylist,
  onSelectSmartPlaylist,
  onOpenCreatePlaylist,
  onImportPlaylistJson,
  onSignInGoogle,
  onSignOut,
}: SidebarProps) {
  const importRef = useRef<HTMLInputElement | null>(null);

  const sidebarBody = (
    <div className="flex h-full flex-col bg-[#0B0D12] border-r border-white/[0.08]">
      {/* Brand Zone */}
      <div className="flex items-center justify-between px-5 py-5 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={() => {
            onNavigate('catalogo');
            onCloseMobile();
          }}
          className="font-display text-lg font-bold tracking-tight text-[#FFFFFF] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded"
        >
          Acervo Sonoro
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fechar menu"
          className="lg:hidden rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav className="px-3 pt-4 pb-2 space-y-1" aria-label="Navegação principal">
        <p className="px-3 pb-1.5 text-[11px] font-medium text-[#6B7280]">Explorar</p>
        {EXPLORE_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                onCloseMobile();
              }}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                active
                  ? 'bg-[#2563EB]/12 text-[#60A5FA]'
                  : 'text-[#D1D5DB] hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2.2 : 1.8} />
              <span>{item.label}</span>
            </button>
          );
        })}

        <div className="pt-2">
          <p className="px-3 pb-1.5 text-[11px] font-medium text-[#6B7280]">Biblioteca</p>
          <button
            type="button"
            onClick={() => {
              onNavigate('favoritos');
              onCloseMobile();
            }}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
              activeSection === 'favoritos'
                ? 'bg-[#2563EB]/12 text-[#60A5FA]'
                : 'text-[#D1D5DB] hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3">
              <Heart className="h-4 w-4 shrink-0" strokeWidth={activeSection === 'favoritos' ? 2.2 : 1.8} />
              Favoritos
            </span>
            <span className="font-mono text-[11px] text-[#9CA3AF] tabular-nums">{favoritesCount}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onNavigate('offline');
              onCloseMobile();
            }}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
              activeSection === 'offline'
                ? 'bg-[#2563EB]/12 text-[#60A5FA]'
                : 'text-[#D1D5DB] hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3">
              <HardDrive className="h-4 w-4 shrink-0" strokeWidth={activeSection === 'offline' ? 2.2 : 1.8} />
              Offline &amp; MP3s
            </span>
            <span className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
              {offlineCloudExtraCount > 0 && (
                <span
                  className="text-[#60A5FA]"
                  title={`${offlineCloudExtraCount} música(s) na nuvem de outro aparelho`}
                >
                  +{offlineCloudExtraCount}
                </span>
              )}
              <span className="text-[#9CA3AF]">{offlineCount}</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onNavigate('recentes');
              onCloseMobile();
            }}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
              activeSection === 'recentes'
                ? 'bg-[#2563EB]/12 text-[#60A5FA]'
                : 'text-[#D1D5DB] hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3">
              <Clock className="h-4 w-4 shrink-0" strokeWidth={activeSection === 'recentes' ? 2.2 : 1.8} />
              Ouvidas recentemente
            </span>
            <span className="font-mono text-[11px] text-[#9CA3AF] tabular-nums">{recentCount}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onNavigate('historico');
              onCloseMobile();
            }}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
              activeSection === 'historico'
                ? 'bg-[#2563EB]/12 text-[#60A5FA]'
                : 'text-[#D1D5DB] hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3">
              <History className="h-4 w-4 shrink-0" strokeWidth={activeSection === 'historico' ? 2.2 : 1.8} />
              Downloads
            </span>
            <span className="font-mono text-[11px] text-[#9CA3AF] tabular-nums">{historyCount}</span>
          </button>
        </div>
      </nav>

      {/* Playlists Section */}
      <div className="mt-3 flex flex-1 flex-col overflow-hidden border-t border-white/[0.06] px-3 pt-3">
        <div className="flex items-center justify-between px-3 pb-2 gap-1">
          <span className="text-[11px] font-medium text-[#6B7280]">Playlists</span>
          <div className="flex items-center gap-1">
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onImportPlaylistJson(file);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              title="Importar playlist (JSON)"
              aria-label="Importar playlist em JSON"
              className="rounded-md p-1 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white transition-colors"
            >
              <Upload className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenCreatePlaylist();
                onCloseMobile();
              }}
              title="Criar nova playlist"
              aria-label="Criar nova playlist"
              className="flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-[#60A5FA] hover:bg-[#2563EB]/12 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Nova
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1 pb-4">
          {playlists.length === 0 ? (
            <div className="px-3 py-3 text-xs leading-relaxed text-[#6B7280]">
              Nenhuma playlist criada. Selecione músicas ou importe um JSON.
            </div>
          ) : (
            playlists.map((pl) => {
              const active = activeSection === 'playlist' && activePlaylistId === pl.id;
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    onSelectPlaylist(pl.id);
                    onCloseMobile();
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                    active
                      ? 'bg-[#2563EB]/12 text-[#60A5FA] font-medium'
                      : 'text-[#D1D5DB] hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ListMusic className="h-4 w-4 shrink-0 opacity-80" />
                    <span className="truncate">{pl.name}</span>
                  </span>
                  <span className="font-mono text-[11px] text-[#9CA3AF] tabular-nums shrink-0">
                    {pl.tracks.length}
                  </span>
                </button>
              );
            })
          )}

          {smartPlaylists.length > 0 && (
            <div className="mt-3 border-t border-white/[0.06] pt-3 space-y-1">
              <p className="flex items-center gap-1.5 px-3 pb-1 text-[11px] font-medium text-[#6B7280]">
                <Sparkles className="h-3 w-3 text-[#60A5FA]" />
                Inteligentes (auto)
              </p>
              {smartPlaylists.map((sp) => {
                const active = activeSection === 'smart' && activeSmartId === sp.id;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => {
                      onSelectSmartPlaylist(sp.id);
                      onCloseMobile();
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                      active
                        ? 'bg-[#2563EB]/15 text-[#60A5FA] font-medium'
                        : 'text-[#D1D5DB] hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <span className="truncate">{sp.name}</span>
                    <span className="font-mono text-[10px] text-[#9CA3AF] tabular-nums shrink-0">
                      {sp.tracks.length}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Optional Cloud Sync Account Panel, Accent Colors & PWA Install */}
      <div className="border-t border-white/[0.06] px-4 py-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-[#9CA3AF]">Cor do tema</span>
          <div className="flex items-center gap-1.5">
            {ACCENT_THEMES.map((t) => {
              const active = accentTheme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  title={t.label}
                  aria-label={`Usar cor ${t.label}`}
                  onClick={() => {
                    applyAccentTheme(t.id);
                    onChangeAccentTheme(t.id);
                  }}
                  className={`h-4.5 w-4.5 rounded-full border-2 transition-transform ${
                    active ? 'scale-115 border-white' : 'border-white/20 hover:scale-105'
                  }`}
                  style={{ backgroundColor: t.primary }}
                />
              );
            })}
          </div>
        </div>
        <PWAInstallButton />
        {user ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-2 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Usuário'}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 rounded-full object-cover shrink-0 border border-white/10"
                  />
                ) : (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#2563EB]/20 text-xs font-semibold text-[#60A5FA]">
                    {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-[#FFFFFF]">
                    {user.displayName || 'Conta conectada'}
                  </p>
                  {user.email && (
                    <p className="truncate text-[10px] text-[#9CA3AF]" title={user.email}>
                      {user.email}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                {onManualSync && (
                  <button
                    type="button"
                    onClick={onManualSync}
                    disabled={syncStatus === 'syncing'}
                    title="Sincronizar agora"
                    aria-label="Sincronizar agora"
                    className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${syncStatus === 'syncing' ? 'animate-spin text-[#60A5FA]' : ''}`}
                    />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onSignOut}
                  title="Trocar ou sair da conta"
                  aria-label="Trocar ou sair da conta"
                  className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <p className="flex items-center gap-1.5 text-[10px] text-[#9CA3AF] px-0.5">
              {syncStatus === 'syncing' && (
                <>
                  <Loader2 className="h-3 w-3 animate-spin text-[#60A5FA] shrink-0" />
                  <span className="truncate">Sincronizando dispositivos...</span>
                </>
              )}
              {syncStatus === 'synced' && (
                <>
                  <Cloud className="h-3 w-3 text-[#60A5FA] shrink-0" />
                  <span className="truncate text-[#D1D5DB]">Sincronizado em tempo real</span>
                </>
              )}
              {syncStatus === 'pending' && (
                <>
                  <CloudOff className="h-3 w-3 text-amber-400 shrink-0" />
                  <span className="truncate text-amber-300">Offline · salvo p/ enviar</span>
                </>
              )}
              {syncStatus === 'offline' && (
                <>
                  <CloudOff className="h-3 w-3 text-[#9CA3AF] shrink-0" />
                  <span className="truncate">Offline · usando cache local</span>
                </>
              )}
              {syncStatus === 'error' && (
                <>
                  <CloudOff className="h-3 w-3 text-red-400 shrink-0" />
                  <span className="truncate text-red-300">Erro na sincronização</span>
                </>
              )}
              {syncStatus === 'idle' && (
                <>
                  <Cloud className="h-3 w-3 text-[#60A5FA] shrink-0" />
                  <span className="truncate">Nuvem ativa</span>
                </>
              )}
            </p>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignInGoogle}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-2 text-xs font-medium text-[#FFFFFF] transition-colors hover:border-[#3B82F6]/50 hover:bg-white/[0.08] whitespace-nowrap shrink-0"
          >
            <LogIn className="h-3.5 w-3.5 text-[#60A5FA]" />
            Entrar para sincronizar
          </button>
        )}
      </div>
    </div>
  );

  const tabletRail = (
    <aside
      aria-label="Navegação lateral compacta"
      className="hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-[72px] md:flex-col md:items-center md:justify-between md:border-r md:border-white/[0.08] md:bg-[#0B0D12] md:py-3.5 md:pt-[max(0.875rem,env(safe-area-inset-top))] md:pb-[max(0.875rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => onNavigate('catalogo')}
          title="Acervo Sonoro"
          aria-label="Acervo Sonoro - Início"
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2563EB]/18 font-display text-sm font-bold tracking-tight text-[#60A5FA] hover:bg-[#2563EB] hover:text-white transition-colors"
        >
          AS
        </button>

        {onOpenMobile && (
          <button
            type="button"
            onClick={onOpenMobile}
            title="Abrir menu completo e playlists"
            aria-label="Abrir menu completo e playlists"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white transition-colors"
          >
            <Menu className="h-5 w-5" />
          </button>
        )}

        <div className="my-1 h-px w-8 bg-white/[0.08]" />

        {EXPLORE_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              title={item.label}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                active
                  ? 'bg-[#2563EB]/15 text-[#60A5FA]'
                  : 'text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <Icon className="h-5 w-5" strokeWidth={active ? 2.2 : 1.8} />
            </button>
          );
        })}

        <div className="my-1 h-px w-8 bg-white/[0.08]" />

        <button
          type="button"
          onClick={() => onNavigate('favoritos')}
          title={`Favoritos (${favoritesCount})`}
          aria-label="Favoritos"
          className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
            activeSection === 'favoritos'
              ? 'bg-[#2563EB]/15 text-[#60A5FA]'
              : 'text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white'
          }`}
        >
          <Heart className={`h-5 w-5 ${activeSection === 'favoritos' ? 'fill-current' : ''}`} />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('offline')}
          title={`Offline & MP3s (${offlineCount})`}
          aria-label="Offline e MP3s"
          className={`relative flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
            activeSection === 'offline'
              ? 'bg-[#2563EB]/15 text-[#60A5FA]'
              : 'text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white'
          }`}
        >
          <HardDrive className="h-5 w-5" />
          {offlineCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] rounded-full bg-[#2563EB] px-1 text-center font-mono text-[9px] font-semibold leading-[16px] text-white tabular-nums">
              {offlineCount > 99 ? '99+' : offlineCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigate('recentes')}
          title={`Ouvidas recentemente (${recentCount})`}
          aria-label="Ouvidas recentemente"
          className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
            activeSection === 'recentes'
              ? 'bg-[#2563EB]/15 text-[#60A5FA]'
              : 'text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white'
          }`}
        >
          <Clock className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('historico')}
          title={`Downloads (${historyCount})`}
          aria-label="Downloads"
          className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
            activeSection === 'historico'
              ? 'bg-[#2563EB]/15 text-[#60A5FA]'
              : 'text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white'
          }`}
        >
          <History className="h-5 w-5" />
        </button>
      </div>

      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={onOpenCreatePlaylist}
          title="Criar nova playlist"
          aria-label="Criar nova playlist"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#60A5FA] hover:bg-[#2563EB] hover:text-white transition-colors"
        >
          <Plus className="h-5 w-5" />
        </button>

        {user ? (
          <button
            type="button"
            onClick={onOpenMobile}
            title={`${user.displayName || user.email || 'Conta conectada'} — abrir conta`}
            aria-label="Abrir conta"
            className="relative flex h-10 w-10 items-center justify-center rounded-full"
          >
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Usuário'}
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-full object-cover ring-1 ring-white/20"
              />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2563EB]/20 text-xs font-semibold text-[#60A5FA]">
                {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
              </div>
            )}
            <span
              className={`absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full ring-2 ring-[#0B0D12] ${
                syncStatus === 'syncing'
                  ? 'animate-pulse bg-[#60A5FA]'
                  : syncStatus === 'error'
                    ? 'bg-red-400'
                    : syncStatus === 'pending' || syncStatus === 'offline'
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
              }`}
            />
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignInGoogle}
            title="Entrar para sincronizar"
            aria-label="Entrar para sincronizar"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#60A5FA] hover:bg-white/[0.1] transition-colors"
          >
            <LogIn className="h-4.5 w-4.5" />
          </button>
        )}
      </div>
    </aside>
  );

  return (
    <>
      {tabletRail}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        {sidebarBody}
      </aside>
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative h-[100dvh] w-72 max-w-[85vw] bg-[#0B0D12] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
