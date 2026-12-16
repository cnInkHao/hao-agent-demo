import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowUpRight, Copy, Loader2, Search, Star, Trash2, Wand2 } from 'lucide-react';
import { AppHeader, OWNER_CHANGED_EVENT, PageShell } from '@/components/AppShell';
import { useOwner } from '@/hooks/use-owner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { appsApi, errorMessage, parseSpec, type AppRecord } from '@/lib/atoms-store';

const KIND_LABEL: Record<string, string> = {
  loan: '贷款测算',
  savings: '储蓄理财',
  generic: '通用计算',
};

function formatDate(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
}

export default function Library() {
  const [records, setRecords] = useState<AppRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await appsApi.listMine();
      setRecords(result.items ?? []);
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      setLoading(false);
    }
  };

  const { ready, user } = useOwner();

  useEffect(() => {
    if (ready) void load();
  }, [ready, user?.id]);

  useEffect(() => {
    const reload = () => void load();
    window.addEventListener(OWNER_CHANGED_EVENT, reload);
    return () => window.removeEventListener(OWNER_CHANGED_EVENT, reload);
  }, []);

  const filtered = useMemo(() => {
    const needle = keyword.trim().toLowerCase();
    const list = needle
      ? records.filter((record) =>
          `${record.title} ${record.tagline} ${record.prompt}`.toLowerCase().includes(needle),
        )
      : records;
    return [...list].sort((a, b) => {
      if (Boolean(a.favorite) !== Boolean(b.favorite)) return a.favorite ? -1 : 1;
      return new Date(b.updated_at ?? 0).getTime() - new Date(a.updated_at ?? 0).getTime();
    });
  }, [records, keyword]);

  const toggleFavorite = async (record: AppRecord) => {
    const next = !record.favorite;
    setRecords((prev) => prev.map((item) => (item.id === record.id ? { ...item, favorite: next } : item)));
    try {
      await appsApi.update(record.id, { favorite: next });
    } catch (issue) {
      setRecords((prev) =>
        prev.map((item) => (item.id === record.id ? { ...item, favorite: !next } : item)),
      );
      toast.error('更新收藏失败', { description: errorMessage(issue) });
    }
  };

  const remove = async (record: AppRecord) => {
    try {
      await appsApi.remove(record.id);
      setRecords((prev) => prev.filter((item) => item.id !== record.id));
      setConfirmId(null);
      toast.success('已删除应用');
    } catch (issue) {
      toast.error('删除失败', { description: errorMessage(issue) });
    }
  };

  const copyLink = async (record: AppRecord) => {
    const url = `${window.location.origin}/app/${record.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('公开链接已复制', { description: url });
    } catch {
      toast.error('复制失败', { description: url });
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <AppHeader />
      <PageShell className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/[0.08] px-3 py-1 text-[11px] font-medium uppercase tracking-[0.14em] text-primary">
              应用库
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              已生成的小工具
            </h1>
            <p className="text-sm text-muted-foreground">
              共 {records.length} 个应用，收藏的会排在前面；点开可继续用自然语言迭代。
              {ready ? (user ? '已登录：换设备登录同一账号也能看到。' : '游客模式：登录后会自动合并到账号，跨设备可见。') : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="搜索标题或需求"
                aria-label="搜索应用"
                className="h-10 w-56 rounded-full border-border bg-card pl-8 text-sm focus-visible:ring-primary/40"
              />
            </div>
            <Button
              asChild
              className="h-10 gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <Link to="/">
                <Wand2 className="h-4 w-4" aria-hidden />
                新建
              </Link>
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
            正在读取应用库…
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/[0.05] p-6 text-sm text-destructive">
            应用库读取失败：{error}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ml-3 h-8 rounded-full text-xs"
              onClick={() => void load()}
            >
              重试
            </Button>
          </div>
        ) : filtered.length ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((record) => {
              const spec = parseSpec(record);
              return (
                <article
                  key={record.id}
                  className="group flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 shadow-sm transition-colors hover:border-primary/30"
                >
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/60 text-lg">
                      {spec?.icon ?? '🧮'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/build/${record.id}`}
                        className="line-clamp-1 text-sm font-semibold text-foreground hover:text-primary"
                      >
                        {record.title || '未命名应用'}
                      </Link>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {record.tagline || record.prompt}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void toggleFavorite(record)}
                      aria-label={record.favorite ? '取消收藏' : '收藏'}
                      aria-pressed={Boolean(record.favorite)}
                      className="rounded-full p-1.5 text-muted-foreground transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Star
                        className={cn('h-4 w-4', record.favorite && 'fill-accent text-accent')}
                        aria-hidden
                      />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="secondary" className="rounded-full text-[10px]">
                      {KIND_LABEL[record.kind] ?? record.kind}
                    </Badge>
                    <Badge variant="secondary" className="rounded-full text-[10px]">
                      v{record.version ?? 1}
                    </Badge>
                    {record.is_public ? (
                      <Badge className="rounded-full bg-primary/10 text-[10px] text-primary hover:bg-primary/10">
                        已公开
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="rounded-full text-[10px]">
                        未公开
                      </Badge>
                    )}
                    <span className="ml-auto text-[11px] text-muted-foreground">
                      {formatDate(record.updated_at)}
                    </span>
                  </div>

                  <div className="mt-auto flex items-center gap-1.5 border-t border-border pt-3">
                    <Button
                      asChild
                      variant="ghost"
                      size="sm"
                      className="h-8 rounded-full px-2.5 text-xs text-foreground hover:bg-muted"
                    >
                      <Link to={`/build/${record.id}`}>打开</Link>
                    </Button>
                    {record.is_public ? (
                      <>
                        <Button
                          asChild
                          variant="ghost"
                          size="sm"
                          className="h-8 gap-1 rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground"
                        >
                          <a href={`/app/${record.slug}`} target="_blank" rel="noopener noreferrer">
                            公开页
                            <ArrowUpRight className="h-3 w-3" aria-hidden />
                          </a>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-full text-muted-foreground hover:text-foreground"
                          onClick={() => void copyLink(record)}
                          aria-label="复制公开链接"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    ) : null}
                    <div className="ml-auto">
                      {confirmId === record.id ? (
                        <span className="flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            className="h-8 rounded-full bg-destructive px-2.5 text-xs font-semibold text-destructive-foreground hover:bg-destructive/90"
                            onClick={() => void remove(record)}
                          >
                            确认删除
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 rounded-full px-2 text-xs text-muted-foreground"
                            onClick={() => setConfirmId(null)}
                          >
                            取消
                          </Button>
                        </span>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-full text-muted-foreground hover:text-destructive"
                          onClick={() => setConfirmId(record.id)}
                          aria-label="删除应用"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="atoms-grid flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-card/60 px-6 py-20 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-card shadow-xs">
              <Wand2 className="h-5 w-5 text-primary" aria-hidden />
            </span>
            <p className="text-sm font-semibold text-foreground">
              {records.length ? '没有匹配的应用' : '还没有生成过应用'}
            </p>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              {records.length
                ? '换个关键词试试，或清空搜索框。'
                : '回到生成工作台，用一句话描述你需要的计算工具。'}
            </p>
            <Button
              asChild
              className="mt-1 h-9 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <Link to="/">去生成</Link>
            </Button>
          </div>
        )}
      </PageShell>
    </div>
  );
}
