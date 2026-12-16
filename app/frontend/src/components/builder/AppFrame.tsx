import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

interface AppFrameProps {
  src: string;
  title: string;
  className?: string;
  /** Smallest height used while the frame has not reported its content yet. */
  minHeight?: number;
}

const HEADER_OFFSET = 88;
const BOTTOM_GAP = 24;
const MIN_VIEWPORT_HEIGHT = 360;

/**
 * Renders a generated app in an isolated document.
 * Height = the frame's real content height, capped to the space left in the
 * viewport, so short apps leave no blank area and long apps never stretch the page.
 */
export function AppFrame({ src, title, className, minHeight = 420 }: AppFrameProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [contentHeight, setContentHeight] = useState<number | null>(null);
  const [viewportCap, setViewportCap] = useState<number>(() =>
    typeof window === 'undefined' ? 800 : window.innerHeight,
  );

  // Cap = screen height minus the sticky header and a small gap, so the whole
  // frame always fits on one screen; longer apps scroll inside the frame.
  const measureCap = useCallback(() => {
    setViewportCap(Math.max(window.innerHeight - HEADER_OFFSET - BOTTOM_GAP, MIN_VIEWPORT_HEIGHT));
  }, []);

  useEffect(() => {
    setContentHeight(null);
    const handleMessage = (event: MessageEvent) => {
      const frame = frameRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      const payload = event.data as { type?: string; height?: number } | null;
      if (!payload || payload.type !== 'atoms:resize' || typeof payload.height !== 'number') return;
      if (!Number.isFinite(payload.height) || payload.height <= 0) return;
      setContentHeight(Math.ceil(payload.height) + 2);
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [src]);

  useEffect(() => {
    measureCap();
    window.addEventListener('resize', measureCap);
    return () => window.removeEventListener('resize', measureCap);
  }, [measureCap]);

  const natural = contentHeight ?? minHeight;
  const height = Math.max(Math.min(natural, viewportCap), Math.min(minHeight, viewportCap));

  return (
    <iframe
      ref={frameRef}
      src={src}
      title={title}
      loading="lazy"
      style={{ height }}
      onLoad={measureCap}
      className={cn('block w-full rounded-xl border border-border bg-background', className)}
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
    />
  );
}
