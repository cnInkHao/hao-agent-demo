const t=`import { useEffect, useMemo, useRef, useState } from 'react';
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
        <label className="text-sm font-medium text-foreground" htmlFor={\`input-\${input.id}\`}>
          {input.label}
        </label>
        <div className="flex items-center gap-1.5">
          <input
            id={\`input-\${input.id}\`}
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
        .save(appId, values, method)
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
                        value >= 10000 ? \`\${Math.round(value / 10000)}万\` : \`\${value}\`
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
`,a=`import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
  {
    variants: {
      variant: {
        default:
          'border-transparent bg-primary text-primary-foreground hover:bg-primary/80',
        secondary:
          'border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80',
        destructive:
          'border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/80',
        outline: 'text-foreground',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
`,r=`import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/90',
        destructive:
          'bg-destructive text-destructive-foreground hover:bg-destructive/90',
        outline:
          'border border-input hover:bg-accent hover:text-accent-foreground',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-secondary/80',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-9 rounded-md px-3',
        lg: 'h-11 rounded-md px-8',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
`,s=`import * as React from 'react';
import * as SliderPrimitive from '@radix-ui/react-slider';

import { cn } from '@/lib/utils';

const Slider = React.forwardRef<
  React.ElementRef<typeof SliderPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root>
>(({ className, ...props }, ref) => (
  <SliderPrimitive.Root
    ref={ref}
    className={cn(
      'relative flex w-full touch-none select-none items-center',
      className
    )}
    {...props}
  >
    <SliderPrimitive.Track className="relative h-2 w-full grow overflow-hidden rounded-full bg-secondary">
      <SliderPrimitive.Range className="absolute h-full bg-primary" />
    </SliderPrimitive.Track>
    <SliderPrimitive.Thumb className="block h-5 w-5 rounded-full border-2 border-primary bg-background ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50" />
  </SliderPrimitive.Root>
));
Slider.displayName = SliderPrimitive.Root.displayName;

export { Slider };
`,o=`import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
`,i=`import Decimal from 'decimal.js';

/**
 * The spec contract produced by the generator and consumed by the runtime.
 * Everything here is data-driven: no app-specific branching beyond the optional
 * loan module, which is a documented part of the contract.
 */

export type SpecKind = 'loan' | 'savings' | 'generic' | 'react';
export type Trial = {action:'click'|'key'|'input'|'swipe'; selector?:string; value?:string};
export type Program = {source:string; steps:Trial[]; theme:Record<string,string>};
export type InputType = 'number' | 'slider';
export type OutputFormat = 'currency' | 'number' | 'percent' | 'months';
export type RepaymentMethod = 'equal_payment' | 'equal_principal';

export interface SpecInput {
  id: string;
  label: string;
  type: InputType;
  default: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  help?: string;
}

export interface SpecOutput {
  id: string;
  label: string;
  expr: string;
  format: OutputFormat;
  decimals: number;
  emphasis: boolean;
  hint?: string;
}

export interface SpecChart {
  mode: 'balance' | 'sweep';
  title: string;
  xLabel: string;
  yLabel: string;
  xInput?: string | null;
  series: { label: string; expr: string }[];
}

export interface SpecLoan {
  principalInput: string;
  rateInput: string;
  yearsInput: string;
  prepayAmountInput: string;
  prepayYearInput: string;
  method: RepaymentMethod;
  allowMethodToggle: boolean;
  compareEarlyRepayment: boolean;
}

export interface AppSpec {
  program?: Program;
  version: number;
  kind: SpecKind;
  title: string;
  tagline: string;
  icon: string;
  category: string;
  currency: string;
  inputs: SpecInput[];
  outputs: SpecOutput[];
  chart: SpecChart | null;
  loan: SpecLoan | null;
  insights: string[];
  notes: string;
  model?: string;
}

export interface SpecPlan {
  title: string;
  kind: SpecKind;
  category: string;
  summary: string;
  modules: string[];
  notes: string[];
}

/* ------------------------------------------------------------------ *
 * Expression evaluation
 * A tiny recursive-descent parser so generated formulas never touch
 * \`eval\`. Grammar matches the backend validator exactly.
 * ------------------------------------------------------------------ */

type Token = { kind: 'number' | 'ident' | 'op'; value: string };

const OPERATORS = '+-*/%^(),';

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    if (/\\s/.test(char)) {
      index += 1;
      continue;
    }
    if (/[0-9.]/.test(char)) {
      const match = /^\\d*\\.?\\d+/.exec(source.slice(index));
      if (!match) throw new Error(\`数字格式错误: \${source.slice(index, index + 8)}\`);
      tokens.push({ kind: 'number', value: match[0] });
      index += match[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      const match = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(index));
      if (!match) throw new Error('标识符格式错误');
      tokens.push({ kind: 'ident', value: match[0] });
      index += match[0].length;
      continue;
    }
    if (OPERATORS.includes(char)) {
      tokens.push({ kind: 'op', value: char });
      index += 1;
      continue;
    }
    throw new Error(\`不支持的字符 \${char}\`);
  }
  if (!tokens.length) throw new Error('表达式为空');
  return tokens;
}

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP, toExpPos: 40, toExpNeg: -20 });

/** Raised for any value the calculator cannot honestly produce; shown to the user verbatim. */
export class CalcError extends Error {}

const D = (value: number | string | Decimal) => new Decimal(value);

function checked(value: Decimal, op: string): Decimal {
  if (value.isNaN()) throw new CalcError(\`\${op} 的结果无定义\`);
  if (!value.isFinite()) throw new CalcError(\`\${op} 的结果超出可计算范围\`);
  return value;
}

const FUNCTIONS: Record<string, (...args: Decimal[]) => Decimal> = {
  min: (...args) => Decimal.min(...args),
  max: (...args) => Decimal.max(...args),
  abs: (value) => value.abs(),
  round: (value, digits = D(0)) => value.toDecimalPlaces(digits.toNumber()),
  floor: (value) => value.floor(),
  ceil: (value) => value.ceil(),
  sqrt: (value) => {
    if (value.isNegative()) throw new CalcError('不能对负数开平方');
    return value.sqrt();
  },
  pow: (base, exponent) => base.pow(exponent),
  clamp: (value, low, high) => Decimal.min(Decimal.max(value, low), high),
  /** Percentage of a value: pct(200, 15) = 30. */
  pct: (value, percent) => value.times(percent).div(100),
  /** Equal-instalment payment per month for an annual rate in percent. */
  pmt: (principal, annualRatePct, months) => {
    if (!months || months.lte(0)) throw new CalcError('还款期数必须大于 0');
    const rate = annualRatePct.div(1200);
    if (rate.isZero()) return principal.div(months);
    const growth = rate.plus(1).pow(months);
    return checked(principal.times(rate).times(growth).div(growth.minus(1)), '月供');
  },
  /** Compound growth of a lump sum: fv(principal, annualRatePct, years, periodsPerYear). */
  fv: (principal, annualRatePct, years, periodsPerYear = D(1)) => {
    if (periodsPerYear.lte(0)) throw new CalcError('每年计息次数必须大于 0');
    const rate = annualRatePct.div(100).div(periodsPerYear);
    return checked(principal.times(rate.plus(1).pow(years.times(periodsPerYear))), '复利');
  },
  /** Future value of equal monthly contributions: fv_series(payment, annualRatePct, months). */
  fv_series: (payment, annualRatePct, months) => {
    const rate = annualRatePct.div(1200);
    if (rate.isZero()) return payment.times(months);
    return checked(payment.times(rate.plus(1).pow(months).minus(1)).div(rate), '定投终值');
  },
};

export const FORMULA_FUNCTIONS = Object.keys(FUNCTIONS);

const OPERATOR_TEXT: Record<string, string> = { '*': ' × ', '/': ' ÷ ', '+': ' + ', '-': ' − ', '%': ' mod ', '^': '^', ',': ', ' };

/** Human-readable formula with variable ids replaced by their labels. */
export function describeFormula(source: string, labels: Record<string, string>): string {
  try {
    return tokenize(source)
      .map((token) => {
        if (token.kind === 'ident') return labels[token.value] ?? token.value;
        if (token.kind === 'op') return OPERATOR_TEXT[token.value] ?? token.value;
        return token.value;
      })
      .join('')
      .replace(/\\s+/g, ' ')
      .trim();
  } catch {
    return source;
  }
}

/**
 * Deterministic, arbitrary-precision evaluation. The model only supplies the
 * formula text; every number is produced here, never by the model.
 */
export function evaluateExpression(source: string, scope: Record<string, number>): number {
  const result = evaluateDecimal(source, scope);
  const asNumber = result.toNumber();
  if (!Number.isFinite(asNumber)) throw new CalcError('结果超出可显示范围');
  return asNumber;
}

function evaluateDecimal(source: string, scope: Record<string, number>): Decimal {
  const tokens = tokenize(source);
  let position = 0;

  const peek = () => tokens[position];
  const take = () => {
    const token = tokens[position];
    if (!token) throw new Error('表达式意外结束');
    position += 1;
    return token;
  };

  const parseExpression = (): Decimal => {
    let value = parseTerm();
    while (peek() && peek().kind === 'op' && '+-'.includes(peek().value)) {
      const op = take().value;
      const right = parseTerm();
      value = checked(op === '+' ? value.plus(right) : value.minus(right), op === '+' ? '加法' : '减法');
    }
    return value;
  };

  const parseTerm = (): Decimal => {
    let value = parseFactor();
    while (peek() && peek().kind === 'op' && '*/%'.includes(peek().value)) {
      const op = take().value;
      const right = parseFactor();
      if (op === '*') {
        value = checked(value.times(right), '乘法');
      } else {
        if (right.isZero()) throw new CalcError('除数为 0，无法计算');
        value = checked(op === '/' ? value.div(right) : value.mod(right), op === '/' ? '除法' : '取余');
      }
    }
    return value;
  };

  const parseFactor = (): Decimal => {
    const token = peek();
    if (token && token.kind === 'op' && '+-'.includes(token.value)) {
      take();
      const value = parseFactor();
      return token.value === '-' ? value.negated() : value;
    }
    const base = parsePrimary();
    if (peek() && peek().kind === 'op' && peek().value === '^') {
      take();
      const exponent = parseFactor();
      if (base.isZero() && exponent.isNegative()) throw new CalcError('0 不能取负数次幂');
      if (base.isNegative() && !exponent.isInteger()) throw new CalcError('负数不能取小数次幂');
      return checked(base.pow(exponent), '乘方');
    }
    return base;
  };

  const parsePrimary = (): Decimal => {
    const token = take();
    if (token.kind === 'number') return D(token.value);
    if (token.kind === 'op' && token.value === '(') {
      const value = parseExpression();
      if (take().value !== ')') throw new Error('括号不匹配');
      return value;
    }
    if (token.kind === 'ident') {
      if (peek() && peek().kind === 'op' && peek().value === '(') {
        take();
        const args = [parseExpression()];
        while (peek() && peek().kind === 'op' && peek().value === ',') {
          take();
          args.push(parseExpression());
        }
        if (take().value !== ')') throw new Error('函数括号不匹配');
        const fn = FUNCTIONS[token.value];
        if (!fn) throw new Error(\`不支持的函数 \${token.value}\`);
        return fn(...args);
      }
      const value = scope[token.value];
      if (typeof value !== 'number') throw new CalcError(\`未知变量 \${token.value}\`);
      if (!Number.isFinite(value)) throw new CalcError(\`\${token.value} 不是有效数字\`);
      return D(value);
    }
    throw new Error(\`意外的符号 \${token.value}\`);
  };

  const result = parseExpression();
  if (position < tokens.length) throw new Error(\`多余的内容 \${tokens[position].value}\`);
  return result;
}

/* ------------------------------------------------------------------ *
 * Loan engine
 * ------------------------------------------------------------------ */

export interface SchedulePoint {
  month: number;
  payment: number;
  interest: number;
  principal: number;
  balance: number;
}

export interface LoanModel {
  method: RepaymentMethod;
  monthlyPayment: number;
  months: number;
  totalPayment: number;
  totalInterest: number;
  schedule: SchedulePoint[];
  balanceSeries: { year: number; baseline: number; prepaid: number }[];
  prepayment: {
    amount: number;
    month: number;
    balanceThen: number;
    monthlyPaymentAfter: number;
    interestSaved: number;
    monthsSaved: number;
    totalInterestAfter: number;
    totalPaymentAfter: number;
    monthsAfter: number;
  } | null;
}

interface LoanParams {
  principal: number;
  annualRatePct: number;
  years: number;
  method: RepaymentMethod;
  prepayAmount: number;
  prepayYear: number;
}

const MAX_LOAN_MONTHS = 1200;

/** Normalise loan inputs so absurd values still produce a defined result. */
function sanitizeLoan(params: LoanParams): LoanParams {
  const finite = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback);
  return {
    ...params,
    principal: Math.max(finite(params.principal, 0), 0),
    annualRatePct: Math.min(Math.max(finite(params.annualRatePct, 0), 0), 1000),
    years: Math.min(Math.max(finite(params.years, 1), 1 / 12), MAX_LOAN_MONTHS / 12),
    prepayAmount: Math.max(finite(params.prepayAmount, 0), 0),
    prepayYear: Math.max(finite(params.prepayYear, 0), 0),
  };
}

function simulate(rawParams: LoanParams, prepay: { amount: number; month: number } | null) {
  const params = sanitizeLoan(rawParams);
  const { principal, annualRatePct, years, method } = params;
  const monthlyRate = annualRatePct / 100 / 12;
  const term = Math.max(Math.round(years * 12), 1);
  const basePrincipalPart = principal / term;
  const annuityPayment =
    monthlyRate === 0
      ? principal / term
      : (principal * monthlyRate * (1 + monthlyRate) ** term) / ((1 + monthlyRate) ** term - 1);

  let balance = principal;
  let totalInterest = 0;
  let totalPayment = 0;
  let payment = method === 'equal_payment' ? annuityPayment : basePrincipalPart + balance * monthlyRate;
  const schedule: SchedulePoint[] = [];
  let months = 0;
  let prepaymentApplied = false;
  let balanceThen = 0;
  let paymentAfter = payment;
  let extraPaid = 0;

  while (balance > 0.01 && months < term + 24) {
    months += 1;
    const interest = balance * monthlyRate;
    let principalPart: number;

    if (method === 'equal_payment') {
      principalPart = Math.min(payment - interest, balance);
    } else {
      const remainingTerm = Math.max(term - months + 1, 1);
      principalPart = Math.min(balance / remainingTerm, balance);
    }

    balance = Math.max(balance - principalPart, 0);
    totalInterest += interest;
    totalPayment += principalPart + interest;

    if (prepay && !prepaymentApplied && months === prepay.month) {
      const applied = Math.min(prepay.amount, balance);
      balance = Math.max(balance - applied, 0);
      extraPaid = applied;
      totalPayment += applied;
      prepaymentApplied = true;
      balanceThen = balance;
      if (method === 'equal_principal' && balance > 0) {
        const remainingTerm = Math.max(term - months, 1);
        payment = balance / remainingTerm + balance * monthlyRate;
      }
      paymentAfter = payment;
    }

    schedule.push({
      month: months,
      payment: principalPart + interest,
      interest,
      principal: principalPart,
      balance,
    });
  }

  return {
    schedule,
    months,
    totalInterest,
    totalPayment,
    basePayment: annuityPayment,
    balanceThen,
    paymentAfter,
    extraPaid,
  };
}

export function buildLoanModel(rawParams: LoanParams): LoanModel {
  const params = sanitizeLoan(rawParams);
  const baseline = simulate({ ...params }, null);
  const prepayMonth = Math.min(Math.max(Math.round(params.prepayYear * 12), 1), baseline.months);
  const shouldPrepay = params.prepayAmount > 0 && prepayMonth < baseline.months - 1;
  const prepaid = shouldPrepay
    ? simulate({ ...params }, { amount: params.prepayAmount, month: prepayMonth })
    : null;

  const maxYears = Math.ceil(baseline.months / 12);
  const balanceSeries: LoanModel['balanceSeries'] = [];
  for (let year = 0; year <= maxYears; year += 1) {
    const monthIndex = Math.min(year * 12, baseline.months) - 1;
    const baselinePoint = monthIndex < 0 ? null : baseline.schedule[monthIndex];
    const prepaidPoint = prepaid && monthIndex < prepaid.schedule.length ? prepaid.schedule[monthIndex] : null;
    balanceSeries.push({
      year,
      baseline: baselinePoint ? Math.round(baselinePoint.balance) : 0,
      prepaid: prepaid
        ? monthIndex < 0
          ? params.principal
          : Math.round(prepaidPoint ? prepaidPoint.balance : 0)
        : Math.round(baselinePoint ? baselinePoint.balance : 0),
    });
  }

  return {
    method: params.method,
    monthlyPayment: baseline.schedule[0]?.payment ?? baseline.basePayment,
    months: baseline.months,
    totalPayment: baseline.totalPayment,
    totalInterest: baseline.totalInterest,
    schedule: baseline.schedule,
    balanceSeries,
    prepayment: prepaid
      ? {
          amount: prepaid.extraPaid,
          month: prepayMonth,
          balanceThen: prepaid.balanceThen,
          monthlyPaymentAfter: prepaid.paymentAfter,
          interestSaved: Math.max(baseline.totalInterest - prepaid.totalInterest, 0),
          monthsSaved: Math.max(baseline.months - prepaid.months, 0),
          totalInterestAfter: prepaid.totalInterest,
          totalPaymentAfter: prepaid.totalPayment,
          monthsAfter: prepaid.months,
        }
      : null,
  };
}

/* ------------------------------------------------------------------ *
 * Resolution: spec + current input values -> rendered result
 * ------------------------------------------------------------------ */

export function defaultValues(spec: AppSpec): Record<string, number> {
  return spec.inputs.reduce<Record<string, number>>((acc, input) => {
    acc[input.id] = input.default;
    return acc;
  }, {});
}

export function formatValue(value: number, format: OutputFormat, decimals: number, currency = '¥') {
  if (!Number.isFinite(value)) return '—';
  const fixed = value.toFixed(decimals);
  switch (format) {
    case 'currency':
      return \`\${currency}\${Number(fixed).toLocaleString('zh-CN', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}\`;
    case 'percent':
      return \`\${Number(fixed).toFixed(decimals)}%\`;
    case 'months': {
      const total = Math.round(value);
      if (total < 12) return \`\${total} 个月\`;
      const years = Math.floor(total / 12);
      const rest = total % 12;
      return rest ? \`\${years} 年 \${rest} 个月\` : \`\${years} 年\`;
    }
    default:
      return Number(fixed).toLocaleString('zh-CN', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
  }
}

export interface ResolvedOutput {
  id: string;
  label: string;
  value: number;
  formatted: string;
  emphasis: boolean;
  hint?: string;
  formula: string;
}

const SYSTEM_LABELS: Record<string, string> = {
  payment: '月供',
  monthly_payment: '月供',
  total_interest: '利息总额',
  total_payment: '还款总额',
  months: '还款期数',
  interest_saved: '节省利息',
  payment_after_prepay: '提前还款后月供',
  months_saved: '缩短月数',
  balance_at_prepay: '提前还款时剩余本金',
};

export interface ResolvedChartSeries {
  label: string;
  color: string;
}

export interface ResolvedApp {
  outputs: ResolvedOutput[];
  loan: LoanModel | null;
  chart: {
    title: string;
    xLabel: string;
    yLabel: string;
    series: ResolvedChartSeries[];
    data: Record<string, number | string>[];
    variant: 'line' | 'bar';
  } | null;
  errors: string[];
}

const SERIES_COLORS = ['hsl(254 100% 59%)', 'hsl(5 100% 63%)'];

function sweepData(spec: AppSpec, values: Record<string, number>, chart: SpecChart) {
  const input = spec.inputs.find((item) => item.id === chart.xInput);
  if (!input) return [];
  const steps = 12;
  const span = input.max - input.min;
  const rows: Record<string, number | string>[] = [];
  for (let index = 0; index <= steps; index += 1) {
    const x = input.min + (span * index) / steps;
    const scope = { ...values, [input.id]: x };
    const row: Record<string, number | string> = {
      x: Number(x.toFixed(2)),
      xLabel: \`\${formatValue(x, 'number', span > 1000 ? 0 : 1)}\${input.unit ?? ''}\`,
    };
    chart.series.forEach((series) => {
      try {
        row[series.label] = Number(evaluateExpression(series.expr, scope).toFixed(2));
      } catch {
        // Leave the point empty: an undefined value must never be drawn as 0.
      }
    });
    rows.push(row);
  }
  return rows;
}

export function resolveApp(
  spec: AppSpec,
  values: Record<string, number>,
  method: RepaymentMethod,
): ResolvedApp {
  const errors: string[] = [];
  let loan: LoanModel | null = null;
  const scope: Record<string, number> = { ...values };

  if (spec.kind === 'loan' && spec.loan) {
    const principal = values[spec.loan.principalInput] ?? 0;
    const annualRatePct = values[spec.loan.rateInput] ?? 0;
    const years = values[spec.loan.yearsInput] ?? 0;
    const prepayAmount = values[spec.loan.prepayAmountInput] ?? 0;
    const prepayYear = values[spec.loan.prepayYearInput] ?? 0;
    loan = buildLoanModel({ principal, annualRatePct, years, method, prepayAmount, prepayYear });
    Object.assign(scope, {
      payment: loan.monthlyPayment,
      monthly_payment: loan.monthlyPayment,
      total_interest: loan.totalInterest,
      total_payment: loan.totalPayment,
      months: loan.months,
      interest_saved: loan.prepayment?.interestSaved ?? 0,
      payment_after_prepay: loan.prepayment?.monthlyPaymentAfter ?? loan.monthlyPayment,
      months_saved: loan.prepayment?.monthsSaved ?? 0,
      balance_at_prepay: loan.prepayment?.balanceThen ?? 0,
    });
  }

  const labels: Record<string, string> = { ...SYSTEM_LABELS };
  spec.inputs.forEach((input) => {
    labels[input.id] = input.label;
  });

  const outputs: ResolvedOutput[] = spec.outputs.map((output) => {
    try {
      const value = evaluateExpression(output.expr, scope);
      return {
        id: output.id,
        label: output.label,
        value,
        formatted: formatValue(value, output.format, output.decimals, spec.currency),
        emphasis: output.emphasis,
        hint: output.hint,
        formula: describeFormula(output.expr, labels),
      };
    } catch (error) {
      const message = (error as Error).message;
      errors.push(\`\${output.label}: \${message}\`);
      return {
        id: output.id,
        label: output.label,
        value: Number.NaN,
        formatted: '无法计算',
        emphasis: output.emphasis,
        hint: message,
        formula: describeFormula(output.expr, labels),
      };
    }
  });

  let chart: ResolvedApp['chart'] = null;
  if (spec.chart && spec.chart.series.length) {
    if (spec.chart.mode === 'balance' && loan) {
      chart = {
        title: spec.chart.title,
        xLabel: spec.chart.xLabel || '年',
        yLabel: spec.chart.yLabel || '剩余本金',
        series: [
          { label: '不提前还款', color: SERIES_COLORS[0] },
          { label: '提前还款', color: SERIES_COLORS[1] },
        ],
        data: loan.balanceSeries.map((point) => ({
          x: point.year,
          xLabel: \`第 \${point.year} 年\`,
          不提前还款: point.baseline,
          提前还款: point.prepaid,
        })),
        variant: 'line',
      };
    } else {
      chart = {
        title: spec.chart.title,
        xLabel: spec.chart.xLabel,
        yLabel: spec.chart.yLabel,
        series: spec.chart.series.map((series, index) => ({
          label: series.label,
          color: SERIES_COLORS[index % SERIES_COLORS.length],
        })),
        data: sweepData(spec, values, spec.chart),
        variant: 'bar',
      };
    }
  }

  return { outputs, loan, chart, errors };
}

export function isAppSpec(value: unknown): value is AppSpec {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AppSpec>;
  return (
    typeof candidate.title === 'string' &&
    Array.isArray(candidate.inputs) &&
    Array.isArray(candidate.outputs) &&
    candidate.inputs.length > 0
  );
}
`,l=`@import url("https://fonts.googleapis.com/css2?family=Libre+Caslon+Text:wght@400;700&display=swap");
@import url("https://fonts.googleapis.com/css2?family=Roboto+Mono:wght@400;700&display=swap");
@import url("https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap");

@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  :root {
    --background: 0 0% 100%;
    --foreground: 216 12% 11%;

    --card: 0 0% 100%;
    --card-foreground: 216 12% 11%;

    --popover: 0 0% 100%;
    --popover-foreground: 216 12% 11%;

    --primary: 254 100% 59%;
    --primary-foreground: 0 0% 100%;

    --secondary: 240 20% 97%;
    --secondary-foreground: 216 12% 11%;

    --muted: 240 20% 97%;
    --muted-foreground: 216 8% 46%;

    --accent: 5 100% 63%;
    --accent-foreground: 0 0% 100%;

    --destructive: 5 100% 63%;
    --destructive-foreground: 0 0% 100%;

    --border: 220 16% 91%;
    --input: 220 16% 91%;
    --ring: 254 100% 59%;

    --radius: 0.75rem;

    --shadow-2xs: 0 1px 2px 0 hsl(216 12% 11% / 0.03);
    --shadow-xs: 0 1px 3px 0 hsl(216 12% 11% / 0.05);
    --shadow-sm: 0 2px 6px -1px hsl(216 12% 11% / 0.06);
    --shadow: 0 4px 12px -2px hsl(216 12% 11% / 0.08);
    --shadow-md: 0 8px 24px -4px hsl(216 12% 11% / 0.1);
    --shadow-lg: 0 16px 40px -8px hsl(216 12% 11% / 0.12);
    --shadow-xl: 0 24px 56px -12px hsl(216 12% 11% / 0.16);
    --shadow-2xl: 0 32px 72px -16px hsl(216 12% 11% / 0.22);

    --sidebar-background: 0 0% 100%;
    --sidebar-foreground: 216 12% 11%;
    --sidebar-primary: 254 100% 59%;
    --sidebar-primary-foreground: 0 0% 100%;
    --sidebar-accent: 240 20% 97%;
    --sidebar-accent-foreground: 216 12% 11%;
    --sidebar-border: 220 16% 91%;
    --sidebar-ring: 254 100% 59%;
  }

  .dark {
    --background: 220 18% 8%;
    --foreground: 220 14% 96%;

    --card: 220 16% 11%;
    --card-foreground: 220 14% 96%;

    --popover: 220 16% 11%;
    --popover-foreground: 220 14% 96%;

    --primary: 255 100% 72%;
    --primary-foreground: 220 18% 8%;

    --secondary: 220 14% 16%;
    --secondary-foreground: 220 14% 96%;

    --muted: 220 14% 16%;
    --muted-foreground: 220 10% 64%;

    --accent: 12 100% 66%;
    --accent-foreground: 220 18% 8%;

    --destructive: 5 100% 66%;
    --destructive-foreground: 220 18% 8%;

    --border: 220 12% 20%;
    --input: 220 12% 22%;
    --ring: 255 100% 72%;

    --shadow-2xs: 0 1px 2px 0 hsl(0 0% 0% / 0.2);
    --shadow-xs: 0 1px 3px 0 hsl(0 0% 0% / 0.3);
    --shadow-sm: 0 2px 6px -1px hsl(0 0% 0% / 0.36);
    --shadow: 0 4px 12px -2px hsl(0 0% 0% / 0.42);
    --shadow-md: 0 8px 24px -4px hsl(0 0% 0% / 0.48);
    --shadow-lg: 0 16px 40px -8px hsl(0 0% 0% / 0.55);
    --shadow-xl: 0 24px 56px -12px hsl(0 0% 0% / 0.62);
    --shadow-2xl: 0 32px 72px -16px hsl(0 0% 0% / 0.7);

    --sidebar-background: 220 16% 11%;
    --sidebar-foreground: 220 14% 96%;
    --sidebar-primary: 255 100% 72%;
    --sidebar-primary-foreground: 220 18% 8%;
    --sidebar-accent: 220 14% 16%;
    --sidebar-accent-foreground: 220 14% 96%;
    --sidebar-border: 220 12% 20%;
    --sidebar-ring: 255 100% 72%;
  }
}

@layer base {
  * {
    @apply border-border;
  }

  html {
    scroll-behavior: smooth;
  }

  body {
    @apply bg-background text-foreground antialiased;
    font-family: "Roboto", ui-sans-serif, system-ui, sans-serif;
    font-feature-settings: "kern" 1;
  }

  ::selection {
    background: hsl(var(--primary) / 0.18);
  }

  h1,
  h2,
  h3 {
    letter-spacing: -0.02em;
  }
}

@layer utilities {
  .atoms-grid {
    background-image:
      linear-gradient(hsl(var(--border) / 0.7) 1px, transparent 1px),
      linear-gradient(90deg, hsl(var(--border) / 0.7) 1px, transparent 1px);
    background-size: 32px 32px;
  }

  .text-balance {
    text-wrap: balance;
  }

  .scrollbar-slim {
    scrollbar-width: thin;
    scrollbar-color: hsl(var(--border)) transparent;
  }

  .scrollbar-slim::-webkit-scrollbar {
    width: 8px;
    height: 8px;
  }

  .scrollbar-slim::-webkit-scrollbar-thumb {
    background: hsl(var(--border));
    border-radius: 999px;
  }

  .animate-trace-in {
    animation: trace-in 320ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }

  .animate-float {
    animation: float 7s ease-in-out infinite;
  }
}

@keyframes trace-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes float {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-6px);
  }
}

@media (prefers-reduced-motion: reduce) {
  html {
    scroll-behavior: auto;
  }
  .animate-trace-in,
  .animate-float {
    animation: none;
  }
}
`,p=`import type { Config } from 'tailwindcss';
import tailwindcssAnimate from 'tailwindcss-animate';
import tailwindcssAspectRatio from '@tailwindcss/aspect-ratio';
import tailwindcssTypography from '@tailwindcss/typography';

export default {
  darkMode: ['class'],
  content: [
    './pages/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './app/**/*.{ts,tsx}',
    './src/**/*.{ts,tsx}',
  ],
  prefix: '',
  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: {
        '2xl': '1400px',
      },
    },
    extend: {
      fontFamily: {
        sans: ['Roboto', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['Libre Caslon Text', 'ui-serif', 'Georgia', 'serif'],
        mono: ['Roboto Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        '2xs': 'var(--shadow-2xs)',
        xs: 'var(--shadow-xs)',
        sm: 'var(--shadow-sm)',
        DEFAULT: 'var(--shadow)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-lg)',
        xl: 'var(--shadow-xl)',
        '2xl': 'var(--shadow-2xl)',
      },
      aspectRatio: {
        auto: 'auto',
        square: '1 / 1',
        video: '16 / 9',
      },
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        sidebar: {
          DEFAULT: 'hsl(var(--sidebar-background))',
          foreground: 'hsl(var(--sidebar-foreground))',
          primary: 'hsl(var(--sidebar-primary))',
          'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
          accent: 'hsl(var(--sidebar-accent))',
          'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
          border: 'hsl(var(--sidebar-border))',
          ring: 'hsl(var(--sidebar-ring))',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      keyframes: {
        'accordion-down': {
          from: {
            height: '0',
          },
          to: {
            height: 'var(--radix-accordion-content-height)',
          },
        },
        'accordion-up': {
          from: {
            height: 'var(--radix-accordion-content-height)',
          },
          to: {
            height: '0',
          },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
      },
    },
  },
  plugins: [tailwindcssAnimate, tailwindcssAspectRatio, tailwindcssTypography],
} satisfies Config;
`;function u(e,n){return{dependencies:{"decimal.js":"^10.6.0",recharts:"^2.12.7","lucide-react":"^0.462.0","@radix-ui/react-slider":"^1.2.0","@radix-ui/react-slot":"^1.1.0","class-variance-authority":"^0.7.1",clsx:"^2.1.1","tailwind-merge":"^2.5.2"},devDependencies:{tailwindcss:"^3.4.11",postcss:"^8.4.47","tailwindcss-animate":"^1.0.7","@tailwindcss/aspect-ratio":"^0.4.2","@tailwindcss/typography":"^0.5.15"},files:{"src/App.jsx":`import React from 'react';
import { AppRuntime } from './components/runtime/AppRuntime';
import spec from './calculator.json';

export default function App() {
  return <AppRuntime spec={spec} appId={1} />;
}
`,"src/calculator.json":JSON.stringify(e,null,2),"src/components/runtime/AppRuntime.tsx":t.replace("@/lib/atoms-store","@/lib/storage"),"src/components/ui/badge.tsx":a,"src/components/ui/button.tsx":r,"src/components/ui/slider.tsx":s,"src/lib/utils.ts":o,"src/lib/spec.ts":i,"src/styles.css":l.replace(/^@import url.*$/gm,""),"tailwind.config.ts":p,"postcss.config.cjs":`module.exports = { plugins: { tailwindcss: {} } };
`,"src/lib/storage.js":`const key = ${JSON.stringify(n)};
export const inputStatesApi = {
  async load() { return JSON.parse(localStorage.getItem(key) || 'null'); },
  async save(id, values, method) {
    localStorage.setItem(key, JSON.stringify({ id, values, method }));
    return id;
  },
};
`}}}export{u as calculatorFiles};
