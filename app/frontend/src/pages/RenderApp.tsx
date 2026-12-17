import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import ReactRuntime from '@/components/runtime/ReactRuntime';
import { AppRuntime } from '@/components/runtime/AppRuntime';
import { useOwner } from '@/hooks/use-owner';
import { appsApi, parseSpec } from '@/lib/atoms-store';
import type { AppSpec } from '@/lib/spec';

export const DRAFT_STORAGE_KEY = 'atoms-demo-draft';

/**
 * Minimal document hosting a generated app. It is loaded inside an iframe by the
 * workspace and the public page, and can also be opened directly as a link.
 */
export default function RenderApp() {
  const { id = '' } = useParams<{ id: string }>();
  const [spec, setSpec] = useState<AppSpec | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading');
  const contentRef = useRef<HTMLDivElement>(null);
  const { ready: ownerReady } = useOwner();

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        if (id === 'draft') {
          const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
          const parsed = raw ? (JSON.parse(raw) as AppSpec) : null;
          if (cancelled) return;
          setSpec(parsed);
          setState(parsed ? 'ready' : 'missing');
          return;
        }
        const record = await appsApi.get(Number(id));
        const parsed = parseSpec(record);
        if (cancelled) return;
        setSpec(parsed);
        setState(parsed ? 'ready' : 'missing');
        if (parsed) document.title = parsed.title;
      } catch {
        if (!cancelled) setState('missing');
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Report the content's own height (not the document height, which always
  // equals at least the iframe height and would make parent and frame grow each other).
  useEffect(() => {
    const node = contentRef.current;
    if (!node) return;
    const report = () => {
      window.parent?.postMessage({ type: 'atoms:resize', height: node.offsetHeight }, '*');
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(node);
    return () => observer.disconnect();
  }, [spec, state, ownerReady]);

  return (
    <div ref={contentRef} className="bg-background">
      {state === 'loading' || !ownerReady ? (
        <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
          正在载入应用…
        </div>
      ) : !spec ? (
        <div className="flex h-40 flex-col items-center justify-center gap-1 text-sm text-muted-foreground">
          <p className="font-medium text-foreground">应用未找到</p>
          <p className="text-xs">链接可能已失效，或该版本已被删除。</p>
        </div>
      ) : (
        <div className="p-4 sm:p-5">
          {spec.program ? <ReactRuntime program={spec.program} id={id === 'draft' ? undefined : Number(id)} /> : <AppRuntime spec={spec} appId={id === 'draft' ? undefined : Number(id)} />}
        </div>
      )}
    </div>
  );
}
