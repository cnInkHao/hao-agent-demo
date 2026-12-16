import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const THEME_KEY = 'atoms-demo-theme';
const LOGO_SRC = '/logo-mark.png';

function BrandMark() {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10">
        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
          <circle cx="12" cy="12" r="3.2" fill="hsl(var(--primary))" />
          <ellipse
            cx="12"
            cy="12"
            rx="9"
            ry="4.6"
            fill="none"
            stroke="hsl(var(--primary))"
            strokeWidth="1.6"
            transform="rotate(-28 12 12)"
          />
          <ellipse
            cx="12"
            cy="12"
            rx="9"
            ry="4.6"
            fill="none"
            stroke="hsl(var(--primary))"
            strokeOpacity="0.55"
            strokeWidth="1.6"
            transform="rotate(38 12 12)"
          />
        </svg>
      </span>
    );
  }
  return (
    <img
      src={LOGO_SRC}
      alt=""
      className="h-8 w-8 object-contain"
      onError={() => setFailed(true)}
    />
  );
}

export function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    return (window.localStorage.getItem(THEME_KEY) as 'light' | 'dark') || 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  return { theme, setTheme, toggle: () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark')) };
}

const NAV = [
  { to: '/', label: '生成工作台' },
  { to: '/apps', label: '应用库' },
];

export function AppHeader({ children }: { children?: React.ReactNode }) {
  const location = useLocation();
  const { theme, toggle } = useTheme();

  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-[1240px] items-center gap-6 px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5">
          <BrandMark />
          <span className="flex flex-col leading-none">
            <span className="text-sm font-semibold tracking-tight text-foreground">Atoms Demo</span>
            <span className="mt-0.5 text-[11px] text-muted-foreground">智能体生成小工具</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 sm:flex" aria-label="主导航">
          {NAV.map((item) => {
            const active = item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  'rounded-full px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                  active
                    ? 'bg-muted font-medium text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {children}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-9 w-9 rounded-full text-muted-foreground hover:text-foreground"
            onClick={toggle}
            aria-label={theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </div>
      </div>
    </header>
  );
}

export function PageShell({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className="min-h-screen bg-background">
      <div className={cn('mx-auto w-full max-w-[1240px] px-4 py-8 sm:px-6 sm:py-10', className)}>
        {children}
      </div>
    </div>
  );
}
