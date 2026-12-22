import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, QrCode, Share2, X } from 'lucide-react';
import type { Playlist } from '../types.ts';
import { formatDuration } from '../utils/format.ts';

interface SharePlaylistModalProps {
  playlist: Playlist | null;
  onClose: () => void;
}

export function SharePlaylistModal({ playlist, onClose }: SharePlaylistModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const shareText = useMemo(() => {
    if (!playlist) return '';
    const header = `🎵 Playlist: ${playlist.name} (${playlist.tracks.length} música${playlist.tracks.length === 1 ? '' : 's'})`;
    const desc = playlist.description ? `\n${playlist.description}` : '';
    const lines = playlist.tracks.slice(0, 40).map((t, idx) => {
      const dur = t.duration > 0 ? ` (${formatDuration(t.duration)})` : '';
      return `${idx + 1}. ${t.artist} — ${t.title}${dur}`;
    });
    const extra =
      playlist.tracks.length > 40
        ? `\n... e mais ${playlist.tracks.length - 40} música(s).`
        : '';
    return `${header}${desc}\n\n${lines.join('\n')}${extra}\n\nCriado no Acervo Sonoro`;
  }, [playlist]);

  const qrPayload = useMemo(() => {
    if (!playlist) return '';
    const compact = {
      app: 'acervo-sonoro',
      name: playlist.name.slice(0, 60),
      tracks: playlist.tracks.slice(0, 15).map((t) => `${t.artist} - ${t.title}`.slice(0, 65)),
    };
    const json = JSON.stringify(compact);
    if (json.length <= 1100) return json;
    return shareText.slice(0, 900);
  }, [playlist, shareText]);

  useEffect(() => {
    if (!playlist || !qrPayload) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(qrPayload, {
      width: 240,
      margin: 2,
      color: { dark: '#050505', light: '#FFFFFF' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [playlist, qrPayload]);

  if (!playlist || typeof document === 'undefined') return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `QR_${playlist.name.replace(/[^\w\-]+/g, '_')}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-end justify-center bg-black/80 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-2xl border border-white/[0.12] bg-[#11141C] p-4 pb-[max(1.1rem,env(safe-area-inset-bottom))] shadow-2xl space-y-4 sm:max-h-[90vh] sm:rounded-2xl sm:p-6 sm:space-y-5"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Compartilhar ${playlist.name}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2563EB]/20 text-[#60A5FA]">
              <Share2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-white truncate">
                Compartilhar playlist
              </h2>
              <p className="truncate text-xs text-[#9CA3AF]">
                {playlist.name} · {playlist.tracks.length} música(s)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-md p-1 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* QR Code */}
        <div className="flex flex-col items-center gap-3 rounded-xl border border-white/[0.08] bg-[#050505] p-4">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR Code da playlist ${playlist.name}`}
              className="h-36 w-36 rounded-lg bg-white p-1 sm:h-44 sm:w-44"
            />
          ) : (
            <div className="flex h-36 w-36 items-center justify-center rounded-lg bg-white/5 text-[#6B7280] sm:h-44 sm:w-44">
              <QrCode className="h-10 w-10" />
            </div>
          )}
          <div className="flex items-center gap-2">
            <p className="text-[11px] text-[#9CA3AF] text-center">
              Escaneie para ver a lista (até 15 faixas no QR)
            </p>
          </div>
          {qrDataUrl && (
            <button
              type="button"
              onClick={handleDownloadQr}
              className="flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/[0.1]"
            >
              <Download className="h-3.5 w-3.5 text-[#60A5FA]" />
              Baixar QR Code
            </button>
          )}
        </div>

        {/* WhatsApp / Text */}
        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#D1D5DB]">
            Texto pronto para enviar (WhatsApp / notas)
          </label>
          <textarea
            readOnly
            value={shareText}
            rows={5}
            className="w-full resize-none rounded-xl border border-white/[0.1] bg-[#050505] p-3 font-mono text-[11px] leading-relaxed text-[#D1D5DB] focus:outline-none"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copiado!' : 'Copiar lista'}
            </button>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-xs font-semibold text-white hover:bg-white/[0.12]"
            >
              <ExternalLink className="h-3.5 w-3.5 text-[#60A5FA]" />
              WhatsApp
            </a>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
