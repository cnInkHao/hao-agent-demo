import { useEffect, useMemo, useRef, useState } from 'react';
import { inputStatesApi } from '@/lib/atoms-store';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownRight, ArrowUpRight, RotateCcw, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';
import {
  formatValue,
  resolveApp,
  defaultValues,
  type AppSpec,
  type RepaymentMethod,
  type SpecInput,
} from '@/lib/spec';

const METHOD_LABEL: Record<RepaymentMethod, string> = {
  equal_payment: '等额本息',
  equal_principal: '等额本金',
};

function InputControl({
  input,
  value,
  onChange,
}: {
  input: SpecInput;
  value: number;
  onChange: (next: number) => void;
}) {
  const clamp = (next: number) => Math.min(Math.max(next, input.min), input.max);
  const display = Number.isInteger(value) ? value : Number(value.toFixed(4));

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <label className="text-sm font-medium text-foreground" htmlFor={`input-${input.id}`}>
          {input.label}
        </label>
        <div className="flex items-center gap-1.5">
          <input
            id={`input-${input.id}`}
            type="number"
            inputMode="decimal"
            value={display}
            min={input.min}
            max={input.max}
            step={input.step}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (event.target.value !== '' && Number.isFinite(next)) onChange(next);
            }}
            className="h-8 w-24 rounded-lg border border-input bg-background px-2 text-right text-sm font-semibold tabular-nums text-foreground outline-none transition focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/40"
          />
          {input.unit ? <span className="text-xs text-muted-foreground">{input.unit}</span> : null}
        </div>
      </div>
      {input.type === 'slider' ? (
        <Slider
          value={[clamp(value)]}
          min={input.min}
          max={input.max}
          step={input.step}
          onValueChange={([next]) => onChange(clamp(next))}
          aria-label={input.label}
        />
      ) : null}
      {input.help ? <p className="text-xs leading-relaxed text-muted-foreground">{input.help}</p> : null}
      {value < input.min || value > input.max ? (
        <p className="text-[11px] font-medium text-foreground">
          超出常用范围（{input.min}–{input.max}），仍按你输入的数值精确计算
        </p>
      ) : null}
    </div>
  );
}

function ResultCard({
  label,
  formatted,
  hint,
  emphasis,
  formula,
}: {
  label: string;
  formatted: string;
  hint?: string;
  emphasis?: boolean;
  formula?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col justify-between gap-1 rounded-xl border p-4 transition-colors',
        emphasis
          ? 'border-primary/25 bg-primary/[0.06] shadow-xs'
          : 'border-border bg-card shadow-2xs',
      )}
    >
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <span
        className={cn(
          'font-semibold tabular-nums tracking-tight',
          emphasis ? 'text-2xl text-primary' : 'text-xl text-foreground',
        )}
      >
        {formatted}
      </span>
      {hint ? <span className="text-[11px] leading-snug text-muted-foreground">{hint}</span> : null}
      {formula ? (
        <span className="mt-1 break-all font-mono text-[10px] leading-snug text-muted-foreground" title="由代码按此公式计算">
          = {formula}
        </span>
      ) : null}
    </div>
  );
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

const SAVE_LABEL: Record<SaveStatus, string> = {
  idle: '',
  saving: '保存中…',
  saved: '已自动保存',
  error: '保存失败，修改后会重试',
};

/** Restore saved values onto the current spec, dropping unknown ids and clamping to range. */
function mergeSaved(spec: AppSpec, saved: Record<string, number>) {
  const base = defaultValues(spec);
  spec.inputs.forEach((input) => {
    const value = saved[input.id];
    if (typeof value === 'number' && Number.isFinite(value)) {
      base[input.id] = value;
    }
  });
  return base;
}

export function AppRuntime({
  spec,
  appId,
  className,
}: {
  spec: AppSpec;
  appId?: number;
  className?: string;
}) {
  const [values, setValues] = useState<Record<string, number>>(() => defaultValues(spec));
  const [method, setMethod] = useState<RepaymentMethod>(spec.loan?.method ?? 'equal_payment');
  const [hydrated, setHydrated] = useState(!appId);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const stateIdRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const initialMethod = spec.loan?.method ?? 'equal_payment';
    setValues(defaultValues(spec));
    setMethod(initialMethod);
    dirtyRef.current = false;
    stateIdRef.current = null;
    setSaveStatus('idle');

    if (!appId) {
      setHydrated(true);
      return;
    }
    setHydrated(false);
    inputStatesApi
      .load(appId)
      .then((saved) => {
        if (cancelled || !saved) return;
        stateIdRef.current = saved.id;
        setValues(mergeSaved(spec, saved.values));
        if (saved.method === 'equal_payment' || saved.method === 'equal_principal') {
          setMethod(saved.method);
        }
        setSaveStatus('saved');
      })
      .catch(() => {
        // Fall back to defaults; the next edit will try to save again.
      })
      .finally(() => {
        if (!cancelled) setHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, [spec, appId]);

  useEffect(() => {
    if (!appId || !hydrated || !dirtyRef.current) return;
    setSaveStatus('saving');
    const timer = window.setTimeout(() => {
      inputStatesApi
        .save(appId, values, method, stateIdRef.current)
        .then((id) => {
          stateIdRef.current = id;
          setSaveStatus('saved');
        })
        .catch(() => setSaveStatus('error'));
    }, 600);
    return () => window.clearTimeout(timer);
  }, [appId, hydrated, values, method]);

  const editValues = (updater: (prev: Record<string, number>) => Record<string, number>) => {
    dirtyRef.current = true;
    setValues(updater);
  };

  const editMethod = (next: RepaymentMethod) => {
    dirtyRef.current = true;
    setMethod(next);
  };

  const resolved = useMemo(() => resolveApp(spec, values, method), [spec, values, method]);

  const yearlySchedule = useMemo(() => {
    if (!resolved.loan) return [];
    const rows: { year: number; principal: number; interest: number; balance: number }[] = [];
    resolved.loan.schedule.forEach((point) => {
      const year = Math.ceil(point.month / 12);
      const current = rows[year - 1];
      if (current) {
        current.principal += point.principal;
        current.interest += point.interest;
        current.balance = point.balance;
      } else {
        rows[year - 1] = {
          year,
          principal: point.principal,
          interest: point.interest,
          balance: point.balance,
        };
      }
    });
    return rows;
  }, [resolved.loan]);

  const prepayment = resolved.loan?.prepayment ?? null;
  const currency = spec.currency || '¥';

  const money = (value: number, decimals = 0) =>
    formatValue(value, 'currency', decimals, currency);

  return (
    <div className={cn('grid gap-5 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]', className)}>
      <section className="h-fit rounded-2xl border border-border bg-card p-5 shadow-sm lg:sticky lg:top-4">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-baseline gap-2">
            <h3 className="text-sm font-semibold text-foreground">参数输入</h3>
            {appId && saveStatus !== 'idle' ? (
              <span
                role="status"
                className={cn(
                  'text-[11px]',
                  saveStatus === 'error' ? 'text-destructive' : 'text-muted-foreground',
                )}
              >
                {SAVE_LABEL[saveStatus]}
              </span>
            ) : null}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => editValues(() => defaultValues(spec))}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重置
          </Button>
        </div>

        <div className="space-y-5">
          {spec.inputs.map((input) => (
            <InputControl
              key={input.id}
              input={input}
              value={values[input.id] ?? input.default}
              onChange={(next) => editValues((prev) => ({ ...prev, [input.id]: next }))}
            />
          ))}
        </div>

        {spec.loan?.allowMethodToggle ? (
          <div className="mt-6 space-y-2">
            <span className="text-sm font-medium text-foreground">还款方式</span>
            <div
              role="tablist"
              aria-label="还款方式"
              className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1"
            >
              {(['equal_payment', 'equal_principal'] as RepaymentMethod[]).map((option) => (
                <button
                  key={option}
                  role="tab"
                  type="button"
                  aria-selected={method === option}
                  onClick={() => editMethod(option)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                    method === option
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {METHOD_LABEL[option]}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <section className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {resolved.outputs.map((output) => (
            <ResultCard
              key={output.id}
              label={output.label}
              formatted={output.formatted}
              hint={output.hint}
              emphasis={output.emphasis}
              formula={output.formula}
            />
          ))}
        </div>

        {resolved.errors.length ? (
          <p className="rounded-xl border border-destructive/30 bg-destructive/[0.06] px-4 py-3 text-xs text-destructive">
            部分公式未能求值：{resolved.errors.join('；')}
          </p>
        ) : null}

        {spec.chart && resolved.chart ? (
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">{resolved.chart.title}</h3>
              <div className="flex items-center gap-3">
                {resolved.chart.series.map((series) => (
                  <span key={series.label} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: series.color }}
                      aria-hidden
                    />
                    {series.label}
                  </span>
                ))}
              </div>
            </div>
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                {resolved.chart.variant === 'line' ? (
                  <AreaChart data={resolved.chart.data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                    <defs>
                      <linearGradient id="balanceGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="hsl(254 100% 59%)" stopOpacity={0.28} />
                        <stop offset="100%" stopColor="hsl(254 100% 59%)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis
                      dataKey="xLabel"
                      tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                      tickLine={false}
                      axisLine={false}
                      interval={Math.max(Math.floor(resolved.chart.data.length / 6) - 1, 0)}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                      tickLine={false}
                      axisLine={false}
                      width={56}
                      tickFormatter={(value: number) =>
                        value >= 10000 ? `${Math.round(value / 10000)}万` : `${value}`
                      }
                    />
                    <RTooltip
                      contentStyle={{
                        borderRadius: 12,
                        border: '1px solid hsl(var(--border))',
                        fontSize: 12,
                        boxShadow: 'var(--shadow-md)',
                      }}
                      formatter={(value: number, name: string) => [money(value), name]}
                    />
                    <Area
                      type="monotone"
                      dataKey="不提前还款"
                      stroke="hsl(254 100% 59%)"
                      strokeWidth={2}
                      fill="url(#balanceGradient)"
                    />
                    <Line
                      type="monotone"
                      dataKey="提前还款"
                      stroke="hsl(5 100% 63%)"
                      strokeWidth={2}
                      dot={false}
                    />
                  </AreaChart>
                ) : (
                  <BarChart data={resolved.chart.data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis
                      dataKey="xLabel"
                      tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                      tickLine={false}
                      axisLine={false}
                      width={52}
                    />
                    <RTooltip
                      contentStyle={{
                        borderRadius: 12,
                        border: '1px solid hsl(var(--border))',
                        fontSize: 12,
                        boxShadow: 'var(--shadow-md)',
                      }}
                    />
                    {resolved.chart.series.map((series) => (
                      <Bar key={series.label} dataKey={series.label} fill={series.color} radius={[4, 4, 0, 0]} />
                    ))}
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              {resolved.chart.xLabel} · {resolved.chart.yLabel || spec.chart.yLabel}
            </p>
          </div>
        ) : null}

        {spec.loan?.compareEarlyRepayment ? (
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">提前还款对比</h3>
              {prepayment ? (
                <Badge className="rounded-full bg-primary/10 text-primary hover:bg-primary/10">
                  第 {Math.ceil(prepayment.month / 12)} 年还 {money(prepayment.amount)}
                </Badge>
              ) : (
                <Badge variant="secondary" className="rounded-full">
                  当前未设置提前还款
                </Badge>
              )}
            </div>

            {prepayment ? (
              <>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    {
                      title: '不提前还款',
                      rows: [
                        ['月供', money(resolved.loan?.monthlyPayment ?? 0, 2)],
                        ['利息总额', money(resolved.loan?.totalInterest ?? 0)],
                        ['结清时间', formatValue(resolved.loan?.months ?? 0, 'months', 0)],
                      ],
                      tone: 'muted' as const,
                    },
                    {
                      title: '提前还款后',
                      rows: [
                        ['月供', money(prepayment.monthlyPaymentAfter, 2)],
                        ['利息总额', money(prepayment.totalInterestAfter)],
                        ['结清时间', formatValue(prepayment.monthsAfter, 'months', 0)],
                      ],
                      tone: 'primary' as const,
                    },
                  ].map((block) => (
                    <div
                      key={block.title}
                      className={cn(
                        'rounded-xl border p-4',
                        block.tone === 'primary'
                          ? 'border-primary/25 bg-primary/[0.05]'
                          : 'border-border bg-muted/40',
                      )}
                    >
                      <p
                        className={cn(
                          'mb-2 text-xs font-semibold',
                          block.tone === 'primary' ? 'text-primary' : 'text-muted-foreground',
                        )}
                      >
                        {block.title}
                      </p>
                      <dl className="space-y-1.5">
                        {block.rows.map(([label, value]) => (
                          <div key={label} className="flex items-baseline justify-between gap-2">
                            <dt className="text-xs text-muted-foreground">{label}</dt>
                            <dd className="text-sm font-medium tabular-nums text-foreground">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <div className="flex items-center gap-2 rounded-xl bg-primary/[0.07] px-4 py-3">
                    <ArrowDownRight className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                    <div>
                      <p className="text-[11px] text-muted-foreground">节省利息</p>
                      <p className="text-base font-semibold tabular-nums text-primary">
                        {money(prepayment.interestSaved)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl bg-accent/[0.08] px-4 py-3">
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-accent" aria-hidden />
                    <div>
                      <p className="text-[11px] text-muted-foreground">缩短期限</p>
                      <p className="text-base font-semibold tabular-nums text-foreground">
                        {formatValue(prepayment.monthsSaved, 'months', 0)}
                      </p>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <p className="rounded-xl bg-muted/50 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                把「计划提前还款」调到 0 以上，并选择提前还款时点，即可看到月供、利息与结清时间的变化。
              </p>
            )}
          </div>
        ) : null}

        {yearlySchedule.length ? (
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h3 className="mb-3 text-sm font-semibold text-foreground">逐年摊还明细</h3>
            <div className="scrollbar-slim max-h-[280px] overflow-auto rounded-xl border border-border">
              <table className="w-full border-collapse text-xs">
                <thead className="sticky top-0 bg-muted text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">年份</th>
                    <th className="px-3 py-2 text-right font-medium">归还本金</th>
                    <th className="px-3 py-2 text-right font-medium">支付利息</th>
                    <th className="px-3 py-2 text-right font-medium">年末剩余本金</th>
                  </tr>
                </thead>
                <tbody>
                  {yearlySchedule.map((row) => (
                    <tr key={row.year} className="border-t border-border/70">
                      <td className="px-3 py-2 text-foreground">第 {row.year} 年</td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                        {money(row.principal)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                        {money(row.interest)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-foreground">
                        {money(row.balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {spec.insights.length ? (
          <div className="rounded-2xl border border-border bg-muted/40 p-5">
            <div className="mb-2 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden />
              <h3 className="text-sm font-semibold text-foreground">阅读提示</h3>
            </div>
            <ul className="space-y-1.5">
              {spec.insights.map((insight) => (
                <li key={insight} className="flex gap-2 text-xs leading-relaxed text-muted-foreground">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" aria-hidden />
                  {insight}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {spec.notes ? <p className="text-[11px] leading-relaxed text-muted-foreground">{spec.notes}</p> : null}
      </section>
    </div>
  );
}
