import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowUpRight, CopyPlus, Loader2, Search, Store } from 'lucide-react';
import { AppHeader, PageShell } from '@/components/AppShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useOwner } from '@/hooks/use-owner';
import { appsApi, errorMessage, getOwnerKey, parseSpec, remixApp, type AppRecord } from '@/lib/atoms-store';

export default function Plaza() {
  const navigate = useNavigate();
  const { ready } = useOwner();
  const [records, setRecords] = useState<AppRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [keyword, setKeyword] = useState('');
  const [copyingId, setCopyingId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await appsApi.listPublic();
      setRecords(result.items ?? []);
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const needle = keyword.trim().toLowerCase();
    if (!needle) return records;
    return records.filter((record) =>
      `${record.title} ${record.tagline} ${record.prompt}`.toLowerCase().includes(needle),
    );
  }, [records, keyword]);

  const remix = async (record: AppRecord) => {
    setCopyingId(record.id);
    try {
      const created = await remixApp(record);
      toast.success('已复制到你的应用库');
      navigate(`/build/${created.id}`);
    } catch (issue) {
      toast.error('复制失败', { description: errorMessage(issue) });
    } finally {
      setCopyingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <AppHeader />
      <PageShell className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/[0.08] px-3 py-1 text-[11px] font-medium uppercase tracking-[0.14em] text-primary">
              <Store className="h-3 w-3" aria-hidden />
              广场
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">大家公开的小工具</h1>
            <p className="text-sm text-muted-foreground">
              所有开启了公开分享的应用都会出现在这里，可直接运行，也可一键复制到自己的应用库继续迭代。
            </p>
          </div>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="搜索广场"
              aria-label="搜索广场"
              className="h-10 w-56 rounded-full border-border bg-card pl-8 text-sm focus-visible:ring-primary/40"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
            正在读取广场…
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/[0.05] p-6 text-sm text-destructive">
            广场读取失败：{error}
            <Button type="button" variant="ghost" size="sm" className="ml-3 h-8 rounded-full text-xs" onClick={() => void load()}>
              重试
            </Button>
          </div>
        ) : filtered.length ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((record) => {
              const spec = parseSpec(record);
              const mine = ready && record.owner_key === getOwnerKey();
              return (
                <article
                  key={record.id}
                  className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 shadow-sm transition-colors hover:border-primary/30"
                >
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/60 text-lg">
                      {spec?.icon ?? '🧮'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-1 text-sm font-semibold text-foreground">{record.title || '未命名应用'}</p>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {record.tagline || record.prompt}
                      </p>
                    </div>
                  </div>
                  <p className="line-clamp-2 rounded-xl bg-muted/50 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                    需求：{record.prompt}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="secondary" className="rounded-full text-[10px]">
                      v{record.version ?? 1}
                    </Badge>
                    {mine ? (
                      <Badge className="rounded-full bg-primary/10 text-[10px] text-primary hover:bg-primary/10">我的</Badge>
                    ) : null}
                  </div>
                  <div className="mt-auto flex items-center gap-1.5 border-t border-border pt-3">
                    <Button asChild variant="ghost" size="sm" className="h-8 gap-1 rounded-full px-2.5 text-xs text-foreground hover:bg-muted">
                      <Link to={`/app/${record.slug}`}>
                        运行
                        <ArrowUpRight className="h-3 w-3" aria-hidden />
                      </Link>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={copyingId === record.id}
                      onClick={() => void remix(record)}
                      className="ml-auto h-8 gap-1 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                    >
                      {copyingId === record.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                      ) : (
                        <CopyPlus className="h-3.5 w-3.5" aria-hidden />
                      )}
                      复制并迭代
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-card/60 px-6 py-20 text-center">
            <p className="text-sm font-semibold text-foreground">{records.length ? '没有匹配的应用' : '广场还是空的'}</p>
            <p className="max-w-sm text-xs text-muted-foreground">生成一个应用并保持「公开」开关打开，它就会出现在这里。</p>
            <Button asChild className="h-9 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90">
              <Link to="/">去生成</Link>
            </Button>
          </div>
        )}
      </PageShell>
    </div>
  );
}
