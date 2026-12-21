import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-24 left-4 z-50 flex items-center gap-2 rounded-lg border border-[#3B82F6]/45 bg-[#191F2C] px-3 py-2 text-xs font-medium text-[#BFDBFE] shadow-xl lg:left-[calc(16rem+1rem)]"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
      <span>Modo offline — suas músicas salvas e MP3s importados continuam funcionando.</span>
    </div>
  );
}
