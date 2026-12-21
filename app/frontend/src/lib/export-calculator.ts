import runtime from '../components/runtime/AppRuntime.tsx?raw';
import badge from '../components/ui/badge.tsx?raw';
import button from '../components/ui/button.tsx?raw';
import slider from '../components/ui/slider.tsx?raw';
import utils from './utils.ts?raw';
import engine from './spec.ts?raw';
import styles from '../index.css?raw';
import tailwind from '../../tailwind.config.ts?raw';
import type {AppSpec} from './spec';

export function calculatorFiles(spec: AppSpec, key: string) {
  return {
    dependencies: {
      'decimal.js':'^10.6.0', recharts:'^2.12.7', 'lucide-react':'^0.462.0',
      '@radix-ui/react-slider':'^1.2.0', '@radix-ui/react-slot':'^1.1.0',
      'class-variance-authority':'^0.7.1', clsx:'^2.1.1', 'tailwind-merge':'^2.5.2',
    },
    devDependencies: {
      tailwindcss:'^3.4.11', postcss:'^8.4.47', 'tailwindcss-animate':'^1.0.7',
      '@tailwindcss/aspect-ratio':'^0.4.2', '@tailwindcss/typography':'^0.5.15',
    },
    files: {
      'src/App.jsx': `import React from 'react';
import { AppRuntime } from './components/runtime/AppRuntime';
import spec from './calculator.json';

export default function App() {
  return <AppRuntime spec={spec} appId={1} />;
}
`,
      'src/calculator.json': JSON.stringify(spec,null,2),
      'src/components/runtime/AppRuntime.tsx': runtime.replace('@/lib/atoms-store','@/lib/storage'),
      'src/components/ui/badge.tsx':badge, 'src/components/ui/button.tsx':button,
      'src/components/ui/slider.tsx':slider, 'src/lib/utils.ts':utils,'src/lib/spec.ts':engine,
      'src/styles.css': styles.replace(/^@import url.*$/gm,''),
      'tailwind.config.ts':tailwind,
      'postcss.config.cjs':`module.exports = { plugins: { tailwindcss: {} } };\n`,
      'src/lib/storage.js': `const key = ${JSON.stringify(key)};
export const inputStatesApi = {
  async load() { return JSON.parse(localStorage.getItem(key) || 'null'); },
  async save(id, values, method) {
    localStorage.setItem(key, JSON.stringify({ id, values, method }));
    return id;
  },
};
`,
    },
  };
}
