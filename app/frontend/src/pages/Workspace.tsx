import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  FlaskConical,
  ShieldCheck,
  Loader2,
  PanelRight,
  Play,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { AppHeader, PageShell } from '@/components/AppShell';
import { AgentTrace, type TraceStep } from '@/components/builder/AgentTrace';
import ReactRuntime from '@/components/runtime/ReactRuntime';
import { AppFrame } from '@/components/builder/AppFrame';
import { DRAFT_STORAGE_KEY } from '@/pages/RenderApp';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useOwner } from '@/hooks/use-owner';
import { runSelfCheck } from '@/lib/self-check';
import {
  appsApi,
  errorMessage,
  getOwnerKey,
  generatePlan,
  generateSpec,
  parseSpec,
  remixApp,
  versionsApi,
  type AppRecord,
  type AppVersionRecord,
} from '@/lib/atoms-store';
import { BUILTIN_MORTGAGE_SPEC } from '@/lib/builtin-spec';
import {readDraft, storeDraft, checkProgress} from '@/lib/react-draft';
import { buildReact } from '@/lib/studio';
import { example } from '@/lib/react-examples';
import { trialRun } from '@/lib/react-frame';
import { OFFLINE_MODEL, offlinePlan, offlineSpec, matchTemplate } from '@/lib/offline-agent';
import { applyLocalEdits, LOCAL_EDIT_EXAMPLES } from '@/lib/local-edit';

const MODEL_TIMEOUT_MS = 60_000;

/** Reject a model call that hangs so the offline path can take over. */
function withTimeout<T>(promise: Promise<T>, ms = MODEL_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(`模型响应超过 ${ms / 1000} 秒`)), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}
import { defaultValues, resolveApp, type AppSpec, type SpecPlan } from '@/lib/spec';

const EXAMPLES = [
  '一个能算房贷月供的计算器，带提前还款对比',
  '做一个 2048 风格的数字合并游戏',
  '待办清单，支持添加、勾选和删除',
];

const TABS = [
  { id: 'preview', label: '预览' },
  { id: 'spec', label: '规格 JSON' },
  { id: 'versions', label: '版本历史' },
] as const;

type TabId = (typeof TABS)[number]['id'];

function formatTime(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function stepDetailForSpec(spec: AppSpec) {
  if(spec.program)return `React 应用 · ${spec.model==='local-react'?'本地示例':'模型生成'} · ${spec.program.steps.length} 步交互检查`;
  const chartText = spec.chart ? '，1 张结果图表' : '';
  const loanText = spec.kind === 'loan' ? '，含提前还款对比' : '';
  return `生成 ${spec.inputs.length} 个输入控件、${spec.outputs.length} 个结果指标${chartText}${loanText}`;
}

export default function Workspace() {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();

  const [prompt, setPrompt] = useState('');
  const [instruction, setInstruction] = useState('');
  const [steps, setSteps] = useState<TraceStep[]>([
    { id: 'plan', label: '规划 Agent · 理解需求', status: 'pending' },
    { id: 'spec', label: '构建 Agent · 构建应用', status: 'pending' },
    { id: 'check', label: '质检 Agent · 运行时自检并保存', status: 'pending' },
  ]);
  const [spec, setSpec] = useState<AppSpec | null>(null);
  const [app, setApp] = useState<AppRecord | null>(null);
  const [versions, setVersions] = useState<AppVersionRecord[]>([]);
  const [running, setRunning] = useState(false);
  const [iterating, setIterating] = useState(false);
  const [tab, setTab] = useState<TabId>('preview');
  const [notice, setNotice] = useState<string | null>(null);
  const [loadingApp, setLoadingApp] = useState(Boolean(id));
  const createdId = useRef<number>();
  const [drill, setDrill] = useState(false);
  const {ready: ownerReady} = useOwner();
  const previewInstance = useRef(0);

  /** Fault drill: force the model path to fail so the offline fallback runs. */
  const callModel = <T,>(request: () => Promise<T>) =>
    drill ? Promise.reject(new Error('故障演练：已模拟模型不可用')) : withTimeout(request());

  const loadApp = useCallback(async (appId: number) => {
    setLoadingApp(true);
    try {
      const record = await appsApi.get(appId);
      const parsed = parseSpec(record);
      previewInstance.current += 1;
      setApp(record);
      setSpec(parsed);
      setLoadingApp(false);
      setPrompt(record.prompt ?? '');
      const history = record.is_mine === false ? [] : await versionsApi.listForApp(appId);
      setVersions(history);
      setSteps([
        {
          id: 'loaded',
          label: `已载入「${record.title}」`,
          status: 'done',
          detail:
            record.is_mine === false
              ? `这是他人公开的应用（v${record.version ?? 1}），你只能运行，输入只保存在你自己的空间。`
              : `当前版本 v${record.version ?? 1}，可以在下方继续用自然语言调整。`,
        },
      ]);
    } catch (error) {
      toast.error('应用载入失败', { description: errorMessage(error) });
    } finally {
      setLoadingApp(false);
    }
  }, []);

  useEffect(() => {
    if (!ownerReady) return;
    if (id && Number(id) === createdId.current) { createdId.current=undefined; return; }
    const draft = readDraft();
    if (draft) {
      setSpec(draft.spec);
      setApp(null);
      setVersions([]);
      setPrompt(draft.prompt);
      setNotice('已恢复本页草稿，请重新保存');
      setLoadingApp(false);
      return;
    }
    if (id) {
      void loadApp(Number(id));
    } else {
      setLoadingApp(false);
    }
  }, [id, loadApp, ownerReady]);

  // Keep an unsaved draft available to the frame route so preview always works.
  useEffect(() => {
    if (spec && !spec.program && !app) {
      window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(spec));
    }
  }, [spec, app]);

  const updateStep = (stepId: string, patch: Partial<TraceStep>) => {
    setSteps((prev) => prev.map((step) => (step.id === stepId ? { ...step, ...patch } : step)));
  };

  const persistNewApp = async (nextSpec: AppSpec, sourcePrompt: string) => {
    const record = await appsApi.create({
      title: nextSpec.title,
      tagline: nextSpec.tagline,
      prompt: sourcePrompt,
      spec: JSON.stringify(nextSpec),
      kind: nextSpec.kind,
      version: 1,
      favorite: false,
      is_public: true,
      model: nextSpec.model ?? '',
    });
    const pending = nextSpec.program ? readDraft()?.progress : undefined;
    if (pending) {
      try { localStorage.setItem(`studio:${getOwnerKey()}:${record.id}`, JSON.stringify({...pending, revision:'empty', dirty:true})); } catch { /* 运行时仍会同步 */ }
    }
    storeDraft(null);
    setApp(record);
    createdId.current=record.id;
    navigate(`/build/${record.id}`, { replace: true });
    setVersions(await versionsApi.listForApp(record.id).catch(() => []));
    return record;
  };

  const [failedPrompt, setFailedPrompt] = useState('');
  const handleGenerate = async (useExample = false) => {
    const trimmed = prompt.trim();
    if (!trimmed || running || iterating) return;

    setFailedPrompt('');
    setRunning(true);
    setNotice(null);
    // 新产物通过试运行之前保留当前预览。
    setTab('preview');
    setSteps([
      { id: 'plan', label: '规划 Agent · 理解需求', status: 'running' },
      { id: 'spec', label: '构建 Agent · 构建应用', status: 'pending' },
      { id: 'check', label: '质检 Agent · 运行时自检并保存', status: 'pending' },
    ]);

    try {
      if (!/计算器|房贷|月供|复利|体积计算|BMI计算/i.test(trimmed) || /2048|游戏|待办|todo/i.test(trimmed)) {
        let verified = '';
        const next = useExample ? example(trimmed) : await buildReact(trimmed,drill,(stage,detail)=>{
          if(stage==='spec'){
            updateStep('plan',{status:'done',detail});
          } else if(stage==='building') {
            updateStep('spec',{status:'running',detail});
            updateStep('check',{status:'pending',detail:''});
          } else {
            if(stage==='verified') verified = detail;
            updateStep('spec',{status:'done'});
            updateStep('check',{status:'running',detail});
          }
        });
        if (!next?.program) throw Error('没有对应的本地示例');
        if (useExample) {
          updateStep('plan',{status:'done',detail:'手动选择本地示例，未调用模型'});
          updateStep('check',{status:'running',detail:'验证示例交互'});
          await trialRun(next.program);
          verified = '本地示例 · 仅浏览器试运行通过';
        }
        updateStep('spec',{status:'done',detail:stepDetailForSpec(next)});
        previewInstance.current += 1;
        storeDraft({spec: next, prompt: trimmed});
        setSpec(next);setApp(null);setVersions([]);
        try {
          await persistNewApp(next,trimmed);
          updateStep('check',{status:'done',detail:`${verified} · 已保存`});
        } catch(issue){
          setNotice('本次结果尚未保存');updateStep('check',{status:'error',detail:errorMessage(issue)});
        }
        return;
      }
      const fallback=()=>{
        if(matchTemplate(trimmed).key==='generic')throw Error('模型暂不可用，没有匹配的本地计算工具。');
        return offlineSpec(trimmed);
      };
      let offline = false;
      let fallbackReason = '';
      let plan: SpecPlan;
      try {
        plan = await callModel(() => generatePlan(trimmed));
      } catch (error) {
        offline = true;
        fallbackReason = errorMessage(error);
        plan = offlinePlan(trimmed);
      }

      updateStep('plan', {
        status: 'done',
        meta: offline ? '本地规则' : plan.kind === 'loan' ? '贷款类' : plan.kind === 'savings' ? '储蓄类' : '通用计算',
        detail: `${offline ? `模型不可用（${fallbackReason}），已切换本地规则引擎。\n` : ''}${plan.summary}\n模块：${plan.modules.join(' · ')}`,
      });
      updateStep('spec', { status: 'running' });

      let nextSpec: AppSpec;
      if (offline) {
        nextSpec = fallback();
      } else {
        try {
          nextSpec = await callModel(() => generateSpec({ prompt: trimmed, plan }));
        } catch (error) {
          offline = true;
          fallbackReason = errorMessage(error);
          nextSpec = fallback();
        }
      }
      updateStep('spec', {
        status: 'done',
        meta: offline ? '本地模板' : undefined,
        detail: offline
          ? `模型不可用（${fallbackReason}），已用本地模板「${nextSpec.title}」生成：${stepDetailForSpec(nextSpec)}`
          : stepDetailForSpec(nextSpec),
      });
      if (offline) {
        toast.warning('模型暂不可用，已使用本地模板生成', { description: fallbackReason });
      }
      updateStep('check', { status: 'running' });

      const probe = resolveApp(nextSpec, defaultValues(nextSpec), nextSpec.loan?.method ?? 'equal_payment');
      const check = runSelfCheck(nextSpec);
      const checkText = `运行时自检 ${check.passed}/${check.total} 通过${check.issues.length ? `（${check.issues.join('；')}）` : ''}`;
      setSpec(nextSpec);setApp(null);setVersions([]);

      try {
        await persistNewApp(nextSpec, trimmed);
        updateStep('check', {
          status: 'done',
          detail: `${checkText}，已保存到应用库。`,
        });
      } catch (error) {
        updateStep('check', {
          status: 'done',
          detail: `${checkText}，已用草稿模式预览；保存到应用库失败：${errorMessage(error)}。网络恢复后可点击「保存到应用库」。`,
        });
        setNotice('本次结果尚未保存');
      }
      if (probe.errors.length) {
        toast.warning('部分公式未能求值', { description: probe.errors.join('；') });
      }
    } catch (error) {
      setSteps((prev) =>
        prev.map((step) =>
          step.status === 'running'
            ? { ...step, status: 'error', detail: errorMessage(error) }
            : step,
        ),
      );
      setFailedPrompt(trimmed);
      toast.error('生成失败', { description: errorMessage(error) });
    } finally {
      setRunning(false);
    }
  };

  const handleBuiltin = async () => {
    if (running) return;
    setRunning(true);
    setNotice(null);
    setSteps([{ id: 'builtin', label: '载入房贷示例（未调用模型）', status: 'running' }]);
    try {
      setApp(null);setVersions([]);setSpec(BUILTIN_MORTGAGE_SPEC);
      setPrompt(EXAMPLES[0]);
      setTab('preview');
      await persistNewApp(BUILTIN_MORTGAGE_SPEC, EXAMPLES[0]);
      updateStep('builtin', { status: 'done', detail: '已载入内置房贷模板并保存到应用库。' });
    } catch (error) {
      updateStep('builtin', { status: 'error', detail: errorMessage(error) });
      setNotice('本次结果尚未保存');
    } finally {
      setRunning(false);
    }
  };

  const handleSaveUnpersisted = async () => {
    if (!spec || app) return;
    try {
      await persistNewApp(spec, prompt.trim() || spec.title);
      toast.success('已保存到应用库');
      setNotice(null);
    } catch (error) {
      toast.error('保存失败', { description: errorMessage(error) });
    }
  };

  const handleIterate = async () => {
    const trimmed = instruction.trim();
    if (!trimmed || !spec || !app || iterating || readOnly) return;

    setIterating(true);
    const stepId = `iter-${Date.now()}`;
    const startedAt = Date.now();
    setSteps((prev) => [
      ...prev,
      {
        id: stepId,
        label: `应用修改：${trimmed}`,
        status: 'running',
        detail: '智能体正在基于当前版本改写规格…',
      },
    ]);
    const ticker = window.setInterval(() => {
      const seconds = Math.round((Date.now() - startedAt) / 1000);
      updateStep(stepId, {
        meta: `${seconds}s`,
        detail:
          seconds < 20
            ? '智能体正在基于当前版本改写规格…'
            : '修改内容较多，仍在生成与校验中，通常不超过 1 分钟…',
      });
    }, 1000);

    try {
      let nextSpec: AppSpec;
      let offlineNote = '';
      if(spec.program){
        nextSpec=await buildReact(app.prompt||spec.title,drill,(_,detail)=>updateStep(stepId,{detail}),spec,trimmed);
        if(JSON.stringify(nextSpec.program)===JSON.stringify(spec.program))throw Error('源码和主题未变化');
      } else try {
        nextSpec = await callModel(() =>
          generateSpec({ prompt: app.prompt || spec.title, baseSpec: spec, instruction: trimmed }),
        );
      } catch (modelError) {
        const reason = errorMessage(modelError);
        let local;
        try {
          local = applyLocalEdits(spec, trimmed);
        } catch (editError) {
          throw new Error(`模型不可用（${reason}）；${errorMessage(editError)}`);
        }
        nextSpec = { ...local.spec, model: OFFLINE_MODEL };
        offlineNote = `模型不可用（${reason}），已用本地规则修改：${local.changes.join('；')}。`;
      }
      if (JSON.stringify({ ...nextSpec, model: '' }) === JSON.stringify({ ...spec, model: '' })) {
        throw new Error('这条修改没有带来任何变化');
      }
      const nextVersion = (app.version ?? 1) + 1;
      await checkProgress(app.id, nextSpec);
      const {revision: created, ...updated} = await versionsApi.commit(app.id, nextVersion, nextSpec, trimmed);
      setSpec(nextSpec);
      setApp(updated);
      setVersions((prev) => [created, ...prev]);
      setTab('preview');setInstruction('');
      window.clearInterval(ticker);
      updateStep(stepId, {
        status: 'done',
        meta: `${Math.round((Date.now() - startedAt) / 1000)}s`,
        detail: `${offlineNote ? `${offlineNote}\n` : ''}已生成 v${nextVersion}：${stepDetailForSpec(nextSpec)}，右侧预览已刷新。`,
      });
      toast.success(`已更新到 v${nextVersion}`, offlineNote ? { description: '本地规则' } : undefined);
    } catch (error) {
      window.clearInterval(ticker);
      updateStep(stepId, {
        status: 'error',
        meta: `${Math.round((Date.now() - startedAt) / 1000)}s`,
        detail: `${errorMessage(error)}。未确认保存结果，请刷新核对版本后重试。`,
      });
      toast.error('迭代失败', { description: errorMessage(error) });
    } finally {
      window.clearInterval(ticker);
      setIterating(false);
    }
  };

  const handleRestore = async (record: AppVersionRecord) => {
    if (!app || iterating || readOnly) return;
    const restored = parseSpec({ spec: record.spec });
    if (!restored) {
      toast.error('该版本数据无法解析');
      return;
    }
    setIterating(true);
    try {
      const nextVersion = (app.version ?? 1) + 1;
      await checkProgress(app.id, restored);
      const {revision: created, ...updated} = await versionsApi.commit(
        app.id, nextVersion, restored, `回滚到 v${record.version}`,
      );
      setSpec(restored);
      setApp(updated);
      setVersions((prev) => [created, ...prev]);
      setTab('preview');
      toast.success(`已回滚到 v${record.version}，并记录为 v${nextVersion}`);
    } catch (error) {
      toast.error('回滚失败', { description: errorMessage(error) });
    } finally {
      setIterating(false);
    }
  };

  const togglePublish = async (next: boolean) => {
    if (!app) return;
    try {
      await appsApi.update(app.id, { is_public: next });
      setApp({ ...app, is_public: next });
      toast.success(next ? '已开启公开分享' : '已关闭公开分享');
    } catch (error) {
      toast.error('更新失败', { description: errorMessage(error) });
    }
  };

  const copyLink = async () => {
    if (!app) return;
    const url = `${window.location.origin}/app/${app.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('公开链接已复制', { description: url });
    } catch {
      toast.error('复制失败', { description: url });
    }
  };

  const readOnly = Boolean(app && app.is_mine === false);
  const [remixing, setRemixing] = useState(false);

  const handleRemix = async () => {
    if (!app || remixing) return;
    setRemixing(true);
    try {
      const created = await remixApp(app);
      toast.success('已复制到你的应用库，可以继续迭代了');
      navigate(`/build/${created.id}`);
    } catch (error) {
      toast.error('复制失败', { description: errorMessage(error) });
    } finally {
      setRemixing(false);
    }
  };

  const specText = useMemo(() => (spec ? JSON.stringify(spec, null, 2) : ''), [spec]);
  const selfCheck = useMemo(() => (spec && !spec.program ? runSelfCheck(spec) : null), [spec]);
  const previous=versions.find(v=>v.version===(app?.version??1)-1);
  const before=previous?parseSpec(previous)?.program:undefined;
  const codeText=spec?.program?`/* 主题 ${JSON.stringify(spec.program.theme)} */\n${spec.program.source}`:specText;
  const busy = running || iterating;

  return (
    <div className="min-h-screen bg-background">
      <AppHeader>
        <Link
          to="/apps"
          className="hidden rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
        >
          应用库
        </Link>
      </AppHeader>

      <PageShell className="space-y-8">
        <section className="space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/[0.08] px-3 py-1 text-[11px] font-medium uppercase tracking-[0.14em] text-primary">
            <Sparkles className="h-3 w-3" aria-hidden />
            智能体工作台
          </span>
          <h1 className="max-w-3xl text-3xl font-bold tracking-tight text-foreground sm:text-[42px] sm:leading-[1.1]">
            用一句话，生成可运行的应用
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            描述你想做的应用，在预览里直接试用。你可以查看源码、继续修改，也可以回到以前的版本。
          </p>
        </section>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:items-start">
          <div className="space-y-4">
            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <label htmlFor="prompt" className="text-sm font-semibold text-foreground">
                想做什么应用？
              </label>
              <Textarea
                id="prompt" maxLength={600} disabled={busy}
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                rows={4}
                placeholder="例如：做个三队抢答计分牌，每队可以加分、扣分"
                className="mt-2 resize-none rounded-xl border-border bg-background text-sm leading-relaxed focus-visible:ring-primary/40"
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    void handleGenerate();
                  }
                }}
              />

              <div className="mt-3 flex flex-wrap gap-1.5">
                {EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => setPrompt(example)}
                    className="rounded-full border border-border bg-muted/60 px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                  >
                    {example.length > 22 ? `${example.slice(0, 22)}…` : example}
                  </button>
                ))}
              </div>

              {failedPrompt && failedPrompt === prompt.trim() && !busy && example(failedPrompt) && (
                <div role="status" className="mt-3 text-sm text-muted-foreground">
                  模型生成未完成。可重新生成，或单独体验不含定制要求的示例。
                  <Button variant="link" className="px-1" onClick={() => void handleGenerate(true)}>使用本地示例</Button>
                </div>
              )}
              <Button
                type="button"
                onClick={() => void handleGenerate()}
                disabled={!prompt.trim() || busy}
                className="mt-4 h-11 w-full gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50"
              >
                {running ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    智能体生成中…
                  </>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4" aria-hidden />
                    {failedPrompt && failedPrompt === prompt.trim() ? '重新生成' : '生成应用'}
                  </>
                )}
              </Button>
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                按 ⌘/Ctrl + Enter 快速生成。若模型暂时不可用，可
                <button
                  type="button"
                  onClick={handleBuiltin}
                  disabled={busy}
                  className="mx-1 underline decoration-dotted underline-offset-2 hover:text-foreground disabled:opacity-50"
                >
                  载入房贷示例
                </button>
                继续体验。
              </p>
              <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border px-3 py-2 text-[11px] text-muted-foreground">
                <FlaskConical className="h-3.5 w-3.5 text-accent" aria-hidden />
                <span className="flex-1">故障演练：模拟模型不可用</span>
                <Switch checked={drill} onCheckedChange={setDrill} aria-label="故障演练" className="scale-90" />
              </label>
            </section>

            {steps.length ? (
              <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-foreground">智能体运行轨迹</h2>
                  {busy ? (
                    <span className="flex items-center gap-1.5 text-[11px] text-primary">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" aria-hidden />
                      运行中
                    </span>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">最近一次运行</span>
                  )}
                </div>
                <AgentTrace steps={steps} />
              </section>
            ) : null}

            {readOnly ? (
              <section className="rounded-2xl border border-primary/20 bg-primary/[0.04] p-5 shadow-sm">
                <h2 className="text-sm font-semibold text-foreground">只读模式</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  这是他人公开的应用，你不能修改它。你的使用进度只保存在你自己的空间，不会影响作者或其他访客。
                </p>
                <Button
                  type="button"
                  onClick={() => void handleRemix()}
                  disabled={remixing}
                  className="mt-3 h-10 w-full gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {remixing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                  复制到我的应用库再迭代
                </Button>
              </section>
            ) : app ? (
              <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-foreground">继续迭代</h2>
                  <Badge variant="secondary" className="rounded-full text-[10px]">
                    v{app.version ?? 1}
                  </Badge>
                </div>
                <Textarea
                  value={instruction} maxLength={600} disabled={busy}
                  onChange={(event) => setInstruction(event.target.value)}
                  rows={3}
                  placeholder={spec?.program?"例如：把主题色改成深蓝色":"例如：增加一个每月收入输入项，显示月供占每月收入的比例"}
                  className="resize-none rounded-xl border-border bg-background text-sm focus-visible:ring-primary/40"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(spec?.program?['主题改成绿色','按钮改成紫色',...(spec.program.source.includes('--board')?['把棋盘背景改成深蓝色']:[])]:LOCAL_EDIT_EXAMPLES.slice(0, 4)).map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => setInstruction(example)}
                      className="rounded-full border border-border bg-muted/60 px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                    >
                      {example}
                    </button>
                  ))}
                </div>
                <Button
                  type="button"
                  onClick={handleIterate}
                  disabled={!instruction.trim() || busy}
                  variant="secondary"
                  className="mt-3 h-10 w-full gap-2 rounded-full text-sm font-medium disabled:opacity-50"
                >
                  {iterating ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  ) : (
                    <Play className="h-4 w-4" aria-hidden />
                  )}
                  应用修改并生成新版本
                </Button>
              </section>
            ) : null}
          </div>

          <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-md">
            <div className="flex flex-wrap items-center gap-3 border-b border-border bg-muted/40 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-border bg-card text-base">
                  {spec?.icon ?? <PanelRight className="h-4 w-4 text-muted-foreground" />}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {spec?.title ?? '实时预览'}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {spec?.program ? (spec.model==='local-react'?'本地示例':'React 源码生成')+' · '+spec.tagline : spec ? spec.tagline : '生成后立刻在这里运行'}
                  </p>
                </div>
              </div>

              <div className="ml-auto flex items-center gap-1.5">
                {selfCheck ? (
                  <span
                    title={selfCheck.issues.join('；') || '默认值、最小值、最大值三组输入全部可计算'}
                    className={cn(
                      'mr-1 hidden items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium sm:inline-flex',
                      selfCheck.issues.length ? 'bg-accent/10 text-accent' : 'bg-primary/10 text-primary',
                    )}
                  >
                    <ShieldCheck className="h-3 w-3" aria-hidden />
                    自检 {selfCheck.passed}/{selfCheck.total}
                  </span>
                ) : null}
                {spec ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5 rounded-full !bg-transparent px-2 text-foreground hover:!bg-transparent"
                    onClick={() => import('@/lib/export-project')
                      .then(({downloadProject}) => downloadProject(spec, app?.slug ?? spec.title))
                      .catch(error => toast.error('工程导出失败', {description:errorMessage(error)}))}
                    aria-label="导出独立 React 工程 ZIP"
                    title="导出独立 React 工程 ZIP"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">导出工程</span>
                  </Button>
                ) : null}
                {app ? (
                  <>
                    {readOnly ? null : (
                    <>
                    <Switch
                      checked={Boolean(app.is_public)}
                      onCheckedChange={(next) => void togglePublish(next)}
                      aria-label="公开分享"
                      className="scale-90"
                    />
                    <span className="mr-1 text-[11px] text-muted-foreground">公开</span>
                    </>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 rounded-full text-muted-foreground hover:text-foreground"
                      onClick={copyLink}
                      aria-label="复制公开链接"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 gap-1 rounded-full px-2 text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => window.open(`/app/${app.slug}`, '_blank', 'noopener')}
                    >
                      公开页
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Button>
                  </>
                ) : null}
              </div>
            </div>

            <div className="flex items-center gap-1 border-b border-border px-3 py-2">
              {TABS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={cn(
                    'rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    tab === item.id
                      ? 'bg-foreground/[0.06] text-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {item.id==='spec'&&spec?.program?'React 源码':item.label}
                </button>
              ))}
              {notice ? (
                <span className="ml-auto flex items-center gap-1.5 text-[11px] text-accent">
                  {notice}
                </span>
              ) : null}
            </div>

            <div className="bg-background p-4 sm:p-5">
              {loadingApp || (spec?.program && !ownerReady) ? (
                <div className="flex h-[420px] items-center justify-center text-sm text-muted-foreground">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                  正在载入应用…
                </div>
              ) : tab === 'preview' ? (
                spec?.program ? (
                  <ReactRuntime key={`${previewInstance.current}:${app?.version ?? 1}`} program={spec.program} id={app?.id} />
                ) : spec ? (
                  <AppFrame
                    key={app ? `${app.id}-v${app.version ?? 1}` : 'draft'}
                    src={app ? `/render/${app.id}?v=${app.version ?? 1}` : '/render/draft'}
                    title={spec.title}
                    minHeight={620}
                  />
                ) : (
                  <div className="atoms-grid flex min-h-[420px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card/60 px-6 py-16 text-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-card shadow-xs">
                      <Sparkles className="h-5 w-5 text-primary" aria-hidden />
                    </span>
                    <p className="text-sm font-semibold text-foreground" role="status">{running ? steps.find(step => step.status === 'running')?.label ?? '正在准备预览…' : '等待生成'}</p>
                    <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
                      输入一个想法，或选择示例。应用通过试运行后会显示在这里。
                    </p>
                  </div>
                )
              ) : tab === 'spec' ? (
                spec ? (
                  <pre className="scrollbar-slim max-h-[520px] overflow-auto rounded-xl border border-border bg-muted/40 p-4 text-[11px] leading-relaxed text-foreground">
                    <code>{codeText}</code>
                    {before&&spec.program&&<details className="mt-4"><summary className="cursor-pointer text-primary">对比上一版 · 查看修改前的源码与主题</summary>{JSON.stringify(before.theme)}{'\n'}{before.source}</details>}
                  </pre>
                ) : (
                  <p className="py-16 text-center text-sm text-muted-foreground">还没有生成规格。</p>
                )
              ) : (
                <div className="space-y-2">
                  {versions.length ? (
                    versions.map((record) => (
                      <div
                        key={record.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                            <Badge variant="secondary" className="rounded-full text-[10px]">
                              v{record.version}
                            </Badge>
                            <span className="truncate">{record.instruction || '未记录说明'}</span>
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {formatTime(record.created_at)}
                          </p>
                        </div>
                        {readOnly ? null : record.version === (app?.version ?? 0) ? (
                          <span className="flex items-center gap-1 text-[11px] text-primary">
                            <Check className="h-3 w-3" aria-hidden />
                            当前版本
                          </span>
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 rounded-full px-3 text-xs text-muted-foreground hover:text-foreground"
                            onClick={() => void handleRestore(record)}
                            disabled={iterating}
                          >
                            回滚到此版本
                          </Button>
                        )}
                      </div>
                    ))
                  ) : (
                    <p className="py-16 text-center text-sm text-muted-foreground">
                      {readOnly ? '版本历史仅对应用作者可见。' : '生成应用后，每次迭代都会留下一个版本快照。'}
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>

        {spec && !app ? (
          <div className="flex items-center gap-3 rounded-2xl border border-accent/30 bg-accent/[0.06] px-4 py-3">
            <p className="text-xs text-foreground">当前结果只存在于本页，刷新会丢失。</p>
            <Button
              type="button"
              size="sm"
              className="ml-auto h-8 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              onClick={() => void handleSaveUnpersisted()}
            >
              保存到应用库
            </Button>
          </div>
        ) : null}
      </PageShell>
    </div>
  );
}
