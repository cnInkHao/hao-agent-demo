import { AlertCircle, Check, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export type TraceStatus = 'pending' | 'running' | 'done' | 'error';

export interface TraceStep {
  id: string;
  label: string;
  detail?: string;
  status: TraceStatus;
  meta?: string;
}

export function AgentTrace({ steps, className }: { steps: TraceStep[]; className?: string }) {
  if (!steps.length) return null;

  return (
    <ol className={cn('space-y-0', className)}>
      {steps.map((step, index) => {
        const isLast = index === steps.length - 1;
        return (
          <li key={step.id} className="animate-trace-in relative flex gap-3 pb-4 last:pb-0">
            {!isLast ? (
              <span
                aria-hidden
                className={cn(
                  'absolute left-[11px] top-6 h-[calc(100%-12px)] w-px',
                  step.status === 'done' ? 'bg-primary/30' : 'bg-border',
                )}
              />
            ) : null}
            <span
              className={cn(
                'relative z-10 mt-0.5 flex h-[23px] w-[23px] shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold',
                step.status === 'done' && 'border-primary/30 bg-primary/10 text-primary',
                step.status === 'running' && 'border-primary/40 bg-primary text-primary-foreground',
                step.status === 'pending' && 'border-border bg-muted text-muted-foreground',
                step.status === 'error' && 'border-destructive/40 bg-destructive/10 text-destructive',
              )}
            >
              {step.status === 'done' ? <Check className="h-3 w-3" aria-hidden /> : null}
              {step.status === 'running' ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : null}
              {step.status === 'error' ? <AlertCircle className="h-3 w-3" aria-hidden /> : null}
              {step.status === 'pending' ? index + 1 : null}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <p
                  className={cn(
                    'text-sm font-medium',
                    step.status === 'pending' ? 'text-muted-foreground' : 'text-foreground',
                  )}
                >
                  {step.label}
                </p>
                {step.meta ? (
                  <span className="text-[11px] tabular-nums text-muted-foreground">{step.meta}</span>
                ) : null}
              </div>
              {step.detail ? (
                <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
                  {step.detail}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
