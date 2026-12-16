import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Copy, Loader2, Lock, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { AppHeader, PageShell } from '@/components/AppShell';
import { AppFrame } from '@/components/builder/AppFrame';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { appsApi, errorMessage, parseSpec, type AppRecord } from '@/lib/atoms-store';
import { type AppSpec } from '@/lib/spec';

export default function PublicApp() {
  const { slug = '' } = useParams<{ slug: string }>();
  const [record, setRecord] = useState<AppRecord | null>(null);
  const [spec, setSpec] = useState<AppSpec | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setState('loading');
      try {
        const found = await appsApi.bySlug(slug);
        if (cancelled) return;
        if (!found) {
          setState('missing');
          return;
        }
        setRecord(found);
        setSpec(parseSpec(found));
        setState('ready');
      } catch (issue) {
        if (cancelled) return;
        setError(errorMessage(issue));
        setState('error');
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success('链接已复制');
    } catch {
      toast.error('复制失败', { description: window.location.href });
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <AppHeader />
      <PageShell className="space-y-6">
        {state === 'loading' ? (
          <div className="flex h-72 items-center justify-center text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
            正在载入应用…
          </div>
        ) : state === 'error' ? (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/[0.05] p-6 text-sm text-destructive">
            载入失败：{error}
          </div>
        ) : state === 'missing' || !record || !spec ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-card/60 px-6 py-20 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-card">
              <Lock className="h-5 w-5 text-muted-foreground" aria-hidden />
            </span>
            <p className="text-sm font-semibold text-foreground">找不到这个应用</p>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              链接可能已失效，或应用所有者关闭了公开分享。
            </p>
            <Button asChild variant="secondary" className="mt-1 h-9 rounded-full px-4 text-xs">
              <Link to="/">回到生成工作台</Link>
            </Button>
          </div>
        ) : !record.is_public ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-card/60 px-6 py-20 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-card">
              <Lock className="h-5 w-5 text-muted-foreground" aria-hidden />
            </span>
            <p className="text-sm font-semibold text-foreground">该应用未公开</p>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              所有者把分享开关关掉了，可以在生成工作台里重新开启公开分享。
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-card text-2xl shadow-xs">
                  {spec.icon}
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">{spec.title}</h1>
                    <Badge variant="secondary" className="rounded-full text-[10px]">
                      v{record.version ?? 1}
                    </Badge>
                    <Badge className="rounded-full bg-primary/10 text-[10px] text-primary hover:bg-primary/10">
                      {spec.category}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{spec.tagline}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 gap-1.5 rounded-full border-border !bg-transparent px-3 text-xs hover:!bg-muted"
                  onClick={() => void copyLink()}
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden />
                  复制链接
                </Button>
                <Button
                  asChild
                  className="h-9 gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  <Link to={`/build/${record.id}`}>
                    <Share2 className="h-3.5 w-3.5" aria-hidden />
                    在生成工作台打开
                  </Link>
                </Button>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card/50 p-4 shadow-sm sm:p-6">
              <AppFrame src={`/render/${record.id}`} title={spec.title} minHeight={640} />
            </div>

            <div className="flex items-center justify-between border-t border-border pt-4">
              <Link
                to="/apps"
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                浏览更多应用
              </Link>
              <span className="text-[11px] text-muted-foreground">
                由 Atoms Demo 智能体根据「{record.prompt}」生成
              </span>
            </div>
          </>
        )}
      </PageShell>
    </div>
  );
}
