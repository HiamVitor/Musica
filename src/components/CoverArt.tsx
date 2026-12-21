import { useState } from 'react';
import { Disc3 } from 'lucide-react';
import royalBlueVinylCover from '../assets/images/royal_blue_vinyl_cover_1797849204723.jpg';

interface CoverArtProps {
  src: string | null;
  alt: string;
  className?: string;
  fallbackVariant?: 'vinyl' | 'mic';
}

export function CoverArt({
  src,
  alt,
  className = 'w-full h-full object-cover',
}: CoverArtProps) {
  const [failed, setFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  if ((!src || failed) && fallbackFailed) {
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
      src={!src || failed ? royalBlueVinylCover : src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => {
        if (!failed && src) setFailed(true);
        else setFallbackFailed(true);
      }}
      className={className}
    />
  );
}
