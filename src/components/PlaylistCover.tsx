import { useMemo, useState } from 'react';
import type { MusicTrack } from '../types.ts';
import { CoverArt } from './CoverArt.tsx';

interface PlaylistCoverProps {
  tracks: MusicTrack[];
  customCoverDataUrl?: string | null;
  alt: string;
  className?: string;
}

export function PlaylistCover({
  tracks,
  customCoverDataUrl,
  alt,
  className = 'h-24 w-24',
}: PlaylistCoverProps) {
  const [failedUrls, setFailedUrls] = useState<Set<string>>(() => new Set());

  const uniqueCovers = useMemo(() => {
    const urls: string[] = [];
    const seen = new Set<string>();
    for (const t of tracks) {
      const u = (t.artworkUrl || '').trim();
      if (!u || seen.has(u) || failedUrls.has(u)) continue;
      seen.add(u);
      urls.push(u);
      if (urls.length >= 4) break;
    }
    return urls;
  }, [tracks, failedUrls]);

  if (customCoverDataUrl) {
    return (
      <div className={`relative overflow-hidden rounded-xl border border-white/[0.1] bg-[#0B0D12] ${className}`}>
        <img
          src={customCoverDataUrl}
          alt={alt}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  if (uniqueCovers.length >= 4) {
    return (
      <div
        className={`relative grid grid-cols-2 grid-rows-2 overflow-hidden rounded-xl border border-white/[0.1] bg-[#0B0D12] ${className}`}
        aria-label={alt}
      >
        {uniqueCovers.slice(0, 4).map((url, idx) => (
          <img
            key={`${url}_${idx}`}
            src={url}
            alt=""
            referrerPolicy="no-referrer"
            onError={() =>
              setFailedUrls((prev) => {
                const next = new Set(prev);
                next.add(url);
                return next;
              })
            }
            className="h-full w-full object-cover"
          />
        ))}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden rounded-xl border border-white/[0.1] bg-[#0B0D12] ${className}`}>
      <CoverArt
        src={uniqueCovers[0] || null}
        alt={alt}
        className="h-full w-full object-cover"
      />
    </div>
  );
}

export async function resizeImageFileToDataUrl(
  file: File,
  maxSize = 512
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler imagem'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagem inválida'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
