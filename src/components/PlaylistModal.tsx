import { useEffect, useState } from 'react';
import { ListMusic, Plus, X } from 'lucide-react';
import type { MusicTrack, Playlist } from '../types.ts';

interface PlaylistModalProps {
  isOpen: boolean;
  mode: 'create' | 'add';
  pendingTracks: MusicTrack[];
  playlists: Playlist[];
  onClose: () => void;
  onCreatePlaylist: (name: string, description: string, initialTracks: MusicTrack[]) => void;
  onAddToExisting: (playlistId: string, tracks: MusicTrack[]) => void;
}

export function PlaylistModal({
  isOpen,
  mode,
  pendingTracks,
  playlists,
  onClose,
  onCreatePlaylist,
  onAddToExisting,
}: PlaylistModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setName('');
      setDescription('');
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Digite um nome para a playlist.');
      return;
    }
    onCreatePlaylist(trimmed, description.trim(), pendingTracks);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div
        className="absolute inset-0 bg-black/75 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="playlist-modal-title"
        className="relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-white/[0.1] bg-[#11141C] p-4 pb-[max(1.1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="playlist-modal-title" className="font-display text-lg font-semibold text-[#FFFFFF]">
              {mode === 'create' ? 'Nova playlist' : 'Adicionar à playlist'}
            </h2>
            <p className="mt-1 text-xs text-[#9CA3AF]">
              {pendingTracks.length > 0
                ? `${pendingTracks.length} faixa${pendingTracks.length > 1 ? 's' : ''} pronta${pendingTracks.length > 1 ? 's' : ''} para incluir.`
                : 'Organize suas músicas favoritas para baixar tudo de uma vez em pastas por gênero.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-md p-1 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Existing playlists selection when adding tracks */}
        {mode === 'add' && playlists.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 text-xs font-medium text-[#9CA3AF]">Escolher playlist existente</p>
            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    onAddToExisting(pl.id, pendingTracks);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between rounded-lg border border-white/[0.08] bg-[#0B0D12] px-3.5 py-2.5 text-left transition-colors hover:border-[#3B82F6]/50 hover:bg-[#191F2C]"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ListMusic className="h-4 w-4 shrink-0 text-[#60A5FA]" />
                    <span className="truncate text-sm font-medium text-[#FFFFFF]">{pl.name}</span>
                  </span>
                  <span className="font-mono text-xs text-[#9CA3AF] tabular-nums shrink-0">
                    {pl.tracks.length} {pl.tracks.length === 1 ? 'faixa' : 'faixas'}
                  </span>
                </button>
              ))}
            </div>
            <div className="my-5 flex items-center gap-3 text-[11px] text-[#6B7280]">
              <div className="h-px flex-1 bg-white/[0.08]" />
              <span>ou crie uma nova</span>
              <div className="h-px flex-1 bg-white/[0.08]" />
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className={mode === 'create' ? 'mt-5 space-y-4' : 'space-y-4'}>
          <div>
            <label htmlFor="playlist-name" className="block text-xs font-medium text-[#D1D5DB]">
              Nome da playlist
            </label>
            <input
              id="playlist-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Ex: Estrada Noturna, Treino, Clássicos"
              maxLength={60}
              className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050505] px-3.5 py-2.5 text-base text-[#FFFFFF] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none sm:text-sm"
            />
            {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
          </div>

          <div>
            <label htmlFor="playlist-desc" className="block text-xs font-medium text-[#D1D5DB]">
              Descrição opcional
            </label>
            <input
              id="playlist-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Músicas selecionadas para ouvir offline"
              maxLength={120}
              className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050505] px-3.5 py-2.5 text-base text-[#FFFFFF] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none sm:text-sm"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-xs font-medium text-[#D1D5DB] hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              {pendingTracks.length > 0 ? 'Criar e adicionar' : 'Criar playlist'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
