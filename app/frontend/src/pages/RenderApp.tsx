import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AppRuntime } from '@/components/runtime/AppRuntime';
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

  useEffect(() => {
    const report = () => {
      const height = document.documentElement.scrollHeight;
      window.parent?.postMessage({ type: 'atoms:resize', height }, '*');
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(document.body);
    window.addEventListener('resize', report);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', report);
    };
  }, [spec, state]);

  if (state === 'loading') {
    return (
      <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
        正在载入应用…
      </div>
    );
  }

  if (!spec) {
    return (
      <div className="flex h-40 flex-col items-center justify-center gap-1 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">应用未找到</p>
        <p className="text-xs">链接可能已失效，或该版本已被删除。</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-4 sm:p-5">
      <AppRuntime spec={spec} />
    </div>
  );
}
