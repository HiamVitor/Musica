import { useState } from 'react';
import { Disc3 } from 'lucide-react';
import royalBlueVinylCover from '../assets/images/royal_blue_vinyl_cover_1797849204723.jpg';

import { isKnownStaticHost } from '../utils/clientCatalog.ts';

interface CoverArtProps {
  src: string | null;
  alt: string;
  className?: string;
  fallbackVariant?: 'vinyl' | 'mic';
}

function normalizeArtworkSrc(raw: string | null): string | null {
  if (!raw) return null;
  if (isKnownStaticHost() && raw.startsWith('/api/artwork/archive/')) {
    const id = raw.slice('/api/artwork/archive/'.length).split('?')[0];
    if (id) return `https://archive.org/services/img/${id}`;
  }
  return raw;
}

export function CoverArt({
  src,
  alt,
  className = 'w-full h-full object-cover',
}: CoverArtProps) {
  const [failed, setFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);
  const resolvedSrc = normalizeArtworkSrc(src);

  if ((!resolvedSrc || failed) && fallbackFailed) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-[#131C30] via-[#0B0D12] to-[#050505] text-[#60A5FA] ${className}`}
        aria-label={alt}
      >
        <Disc3 className="w-1/3 h-1/3 opacity-55" strokeWidth={1.5} />
      </div>
    );
  }

  return (
    <img
      src={!resolvedSrc || failed ? royalBlueVinylCover : resolvedSrc}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => {
        if (!failed && resolvedSrc) setFailed(true);
        else setFallbackFailed(true);
      }}
      className={className}
    />
  );
}
