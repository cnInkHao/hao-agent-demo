import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

interface AppFrameProps {
  src: string;
  title: string;
  className?: string;
  minHeight?: number;
}

/**
 * Renders a generated app in an isolated document. The frame reports its own
 * content height so the parent never has to guess a viewport size.
 */
export function AppFrame({ src, title, className, minHeight = 560 }: AppFrameProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(minHeight);

  useEffect(() => {
    setHeight(minHeight);
    const handleMessage = (event: MessageEvent) => {
      const frame = frameRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      const payload = event.data as { type?: string; height?: number } | null;
      if (!payload || payload.type !== 'atoms:resize' || typeof payload.height !== 'number') return;
      setHeight(Math.max(minHeight, Math.min(Math.ceil(payload.height) + 4, 6000)));
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [minHeight, src]);

  return (
    <iframe
      ref={frameRef}
      src={src}
      title={title}
      loading="lazy"
      style={{ height }}
      className={cn('w-full rounded-xl border border-border bg-background', className)}
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
    />
  );
}
