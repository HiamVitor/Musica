import { useEffect, useState } from 'react';

export type DeviceTier = 'mobile' | 'tablet' | 'desktop';
export type ViewportOrientation = 'portrait' | 'landscape';

export interface DeviceLayout {
  device: DeviceTier;
  orientation: ViewportOrientation;
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isMobileDesktopMode: boolean;
  isTouch: boolean;
  isCompactHeight: boolean;
  width: number;
  height: number;
}

function readViewportMetrics(): DeviceLayout {
  if (typeof window === 'undefined') {
    return {
      device: 'desktop',
      orientation: 'landscape',
      isMobile: false,
      isTablet: false,
      isDesktop: true,
      isMobileDesktopMode: false,
      isTouch: false,
      isCompactHeight: false,
      width: 1280,
      height: 800,
    };
  }

  const vv = window.visualViewport;
  const width = Math.round(vv?.width ?? window.innerWidth);
  const height = Math.round(vv?.height ?? window.innerHeight);
  const orientation: ViewportOrientation = height >= width ? 'portrait' : 'landscape';

  let isTouch = false;
  try {
    isTouch =
      window.matchMedia('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0;
  } catch {
    isTouch = false;
  }

  // Android/iOS browsers with "Desktop site" enabled report ~980px wide with tall phone aspect ratios (>= 1.55)
  const aspectRatio = width > 0 ? height / width : 1;
  const isMobileDesktopMode =
    isTouch && orientation === 'portrait' && width >= 640 && aspectRatio >= 1.55;

  let device: DeviceTier;
  if (width < 768 || isMobileDesktopMode) {
    device = 'mobile';
  } else if (width < 1024 || (isTouch && width < 1180 && orientation === 'portrait')) {
    device = 'tablet';
  } else {
    device = 'desktop';
  }

  const isCompactHeight = orientation === 'landscape' && height <= 760;

  return {
    device,
    orientation,
    isMobile: device === 'mobile',
    isTablet: device === 'tablet',
    isDesktop: device === 'desktop',
    isMobileDesktopMode,
    isTouch,
    isCompactHeight,
    width,
    height,
  };
}

function applyRootAttributes(layout: DeviceLayout) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-device', layout.device);
  root.setAttribute('data-orientation', layout.orientation);
  root.setAttribute('data-touch', layout.isTouch ? 'true' : 'false');
  root.setAttribute('data-compact-height', layout.isCompactHeight ? 'true' : 'false');
  root.setAttribute('data-mobile-desktop', layout.isMobileDesktopMode ? 'true' : 'false');
}

export function useDeviceLayout(): DeviceLayout {
  const [layout, setLayout] = useState<DeviceLayout>(() => {
    const initial = readViewportMetrics();
    applyRootAttributes(initial);
    return initial;
  });

  useEffect(() => {
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const next = readViewportMetrics();
        applyRootAttributes(next);
        setLayout((prev) => {
          if (
            prev.device === next.device &&
            prev.orientation === next.orientation &&
            prev.isTouch === next.isTouch &&
            prev.isCompactHeight === next.isCompactHeight &&
            Math.abs(prev.width - next.width) < 12 &&
            Math.abs(prev.height - next.height) < 12
          ) {
            return prev;
          }
          return next;
        });
      });
    };

    update();
    window.addEventListener('resize', update, { passive: true });
    window.addEventListener('orientationchange', update, { passive: true });
    window.visualViewport?.addEventListener('resize', update, { passive: true });

    let pointerMq: MediaQueryList | null = null;
    try {
      pointerMq = window.matchMedia('(pointer: coarse)');
      pointerMq.addEventListener?.('change', update);
    } catch {
      // ignore older browsers
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
      pointerMq?.removeEventListener?.('change', update);
    };
  }, []);

  return layout;
}
