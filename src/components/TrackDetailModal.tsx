import { useEffect, useRef, useState } from 'react';
import { Download, ImagePlus, Loader2, RotateCcw, Save, X } from 'lucide-react';
import type { MusicTrack } from '../types.ts';
import { formatDuration, trackKey } from '../utils/format.ts';
import { updateOfflineTrackMeta } from '../utils/offlineDb.ts';
import {
  isKnownStaticHost,
  markBackendAvailable,
  resolveDirectTrackStreamUrl,
} from '../utils/clientCatalog.ts';
import { CoverArt } from './CoverArt.tsx';

interface TrackDetailModalProps {
  track: MusicTrack | null;
  onClose: () => void;
  onDownloaded: (track: MusicTrack, title: string, artist: string) => void;
  onLocalUpdated?: () => void;
}

export function TrackDetailModal({
  track,
  onClose,
  onDownloaded,
  onLocalUpdated,
}: TrackDetailModalProps) {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [genre, setGenre] = useState('');
  const [year, setYear] = useState('');
  const [customCoverDataUrl, setCustomCoverDataUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (track) {
      setTitle(track.title);
      setArtist(track.artist);
      setAlbum(track.album || `${track.artist} — Single`);
      setGenre(track.genre);
      setYear(track.year ? String(track.year) : '');
      setCustomCoverDataUrl(null);
      setBusy(false);
      setErrorMsg(null);
    }
  }, [track]);

  if (!track) return null;

  const handleCoverFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      setErrorMsg('Use apenas imagens JPG ou PNG para a capa.');
      return;
    }
    if (file.size > 3.5 * 1024 * 1024) {
      setErrorMsg('A imagem da capa deve ter no máximo 3,5 MB.');
      return;
    }
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomCoverDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !artist.trim()) {
      setErrorMsg('Título e artista são obrigatórios.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);

    try {
      const parsedYear = year.trim() ? parseInt(year.trim(), 10) : null;
      const safeYear = parsedYear && parsedYear >= 1900 && parsedYear <= 2030 ? parsedYear : null;

      if (track.source === 'local') {
        let artworkBlob: Blob | undefined = undefined;
        if (customCoverDataUrl) {
          const resp = await fetch(customCoverDataUrl);
          artworkBlob = await resp.blob();
        }
        await updateOfflineTrackMeta(trackKey(track), {
          title: title.trim(),
          artist: artist.trim(),
          album: album.trim() || title.trim(),
          genre: genre.trim() || 'Importada',
          year: safeYear,
          ...(artworkBlob ? { artworkBlob } : {}),
        });
        onLocalUpdated?.();
        onClose();
        return;
      }

      let blob: Blob;
      if (isKnownStaticHost()) {
        const directRes = await fetch(resolveDirectTrackStreamUrl(track));
        if (!directRes.ok) throw new Error('Falha ao baixar o arquivo MP3.');
        blob = await directRes.blob();
      } else {
        const res = await fetch('/api/download/track-custom', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source: track.source,
            id: track.id,
            title: title.trim(),
            artist: artist.trim(),
            album: album.trim() || title.trim(),
            genre: genre.trim() || 'Geral',
            year: parsedYear && parsedYear >= 1900 && parsedYear <= 2030 ? parsedYear : null,
            archiveFile: track.archiveFile,
            customCoverDataUrl,
          }),
        });
        if (res.status === 404 || res.status === 405) {
          markBackendAvailable(false);
          const directRes = await fetch(resolveDirectTrackStreamUrl(track));
          if (!directRes.ok) throw new Error('Falha ao baixar o arquivo MP3.');
          blob = await directRes.blob();
        } else {
          if (!res.ok) {
            const body = await res.json().catch(() => null);
            throw new Error(body?.error || 'Falha ao gerar o arquivo MP3.');
          }
          blob = await res.blob();
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeName = `${artist.trim()} - ${title.trim()}`.replace(/[/\\<>:"|?*]/g, ' ').trim();
      a.download = `${safeName}.mp3`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      onDownloaded(track, title.trim(), artist.trim());
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro inesperado ao baixar MP3.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div
        className="absolute inset-0 bg-black/75 backdrop-blur-xs"
        onClick={() => !busy && onClose()}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-modal-title"
        className="relative flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-white/[0.1] bg-[#11141C] shadow-2xl sm:max-h-[90vh] sm:rounded-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-4 py-3.5 sm:gap-4 sm:px-6 sm:py-4">
          <div>
            <h2 id="detail-modal-title" className="font-display text-lg font-semibold text-[#FFFFFF]">
              Detalhes e editor de metadados MP3
            </h2>
            <p className="mt-0.5 text-xs text-[#9CA3AF]">
              Edite as tags ID3v2.3 e a capa antes de embutir no arquivo final.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Fechar"
            className="rounded-md p-1 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleDownloadCustom} className="flex-1 overflow-y-auto px-4 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6">
          <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-[200px_1fr]">
            {/* Cover preview & custom upload */}
            <div className="mx-auto w-full max-w-[168px] space-y-2.5 md:mx-0 md:max-w-none md:space-y-3">
              <div className="aspect-square w-full overflow-hidden rounded-xl border border-white/[0.08] bg-[#0B0D12]">
                {customCoverDataUrl ? (
                  <img
                    src={customCoverDataUrl}
                    alt="Nova capa personalizada"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <CoverArt
                    src={track.artworkUrl}
                    alt={track.title}
                    className="h-full w-full object-cover"
                  />
                )}
              </div>

              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png"
                onChange={handleCoverFile}
                className="hidden"
              />
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3 py-2 text-xs font-medium text-[#FFFFFF] hover:bg-white/[0.1]"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-[#60A5FA]" />
                  Trocar capa
                </button>
                {customCoverDataUrl && (
                  <button
                    type="button"
                    onClick={() => setCustomCoverDataUrl(null)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs text-[#9CA3AF] hover:bg-white/[0.05] hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Usar capa original
                  </button>
                )}
              </div>

              <div className="rounded-lg bg-[#050505] p-3 text-[11px] text-[#9CA3AF] space-y-1 border border-white/[0.06]">
                <p>
                  <span className="text-[#6B7280]">Duração:</span>{' '}
                  <span className="font-mono text-[#D1D5DB] tabular-nums">
                    {formatDuration(track.duration)}
                  </span>
                </p>
                <p>
                  <span className="text-[#6B7280]">Qualidade:</span>{' '}
                  <span className="text-[#D1D5DB]">{track.bitrateLabel}</span>
                </p>
                <p>
                  <span className="text-[#6B7280]">Origem:</span>{' '}
                  <span className="text-[#D1D5DB]">
                    {track.source === 'audius'
                      ? 'Audius'
                      : track.source === 'local'
                        ? 'Arquivo Local (Dispositivo)'
                        : 'Internet Archive'}
                  </span>
                </p>
                <p>
                  <span className="text-[#6B7280]">Versão:</span>{' '}
                  <span className="text-[#60A5FA]">Original</span>
                </p>
              </div>
            </div>

            {/* ID3 Fields */}
            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#D1D5DB]">Título (TIT2)</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={150}
                  className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050505] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#3B82F6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#D1D5DB]">Artista (TPE1)</label>
                <input
                  type="text"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  maxLength={120}
                  className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050505] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#3B82F6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#D1D5DB]">Álbum (TALB)</label>
                <input
                  type="text"
                  value={album}
                  onChange={(e) => setAlbum(e.target.value)}
                  maxLength={150}
                  className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050505] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#3B82F6] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#D1D5DB]">Gênero (TCON)</label>
                  <input
                    type="text"
                    value={genre}
                    onChange={(e) => setGenre(e.target.value)}
                    maxLength={80}
                    className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050505] px-3 py-2 text-sm text-[#FFFFFF] focus:border-[#3B82F6] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D1D5DB]">Ano (TYER)</label>
                  <input
                    type="number"
                    min={1900}
                    max={2030}
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    placeholder="Ex: 2024"
                    className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050505] px-3 py-2 font-mono text-sm text-[#FFFFFF] focus:border-[#3B82F6] focus:outline-none tabular-nums"
                  />
                </div>
              </div>

              {errorMsg && (
                <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  {errorMsg}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={busy}
                  className="rounded-lg px-4 py-2 text-xs font-medium text-[#D1D5DB] hover:bg-white/[0.06]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : track.source === 'local' ? (
                    <Save className="h-4 w-4" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  {busy
                    ? 'Salvando...'
                    : track.source === 'local'
                      ? 'Salvar alterações'
                      : 'Baixar MP3 com tags'}
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
