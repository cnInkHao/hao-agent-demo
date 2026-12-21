import {strToU8, zipSync} from 'fflate';
import type {AppSpec, Program} from './spec';
import {programStyles} from './program-styles';

function reactFiles(program: Program, key: string) {
  return {
    dependencies: {}, devDependencies: {},
    files: {
      'src/App.jsx': `import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useProgress } from './useProgress';

${program.source}

export default App;
`,
      'src/styles.css': programStyles(program.theme),
      'src/useProgress.js': `import { useState, useLayoutEffect } from 'react';

const key = ${JSON.stringify(key)};

export function useProgress(seed) {
  const [state, setState] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || '{}');
      return { ...seed, ...saved };
    } catch {
      return seed;
    }
  });
  useLayoutEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(state)); }
    catch (error) { console.warn('本机进度保存失败', error); }
  }, [state]);
  return [state, setState];
}
`,
    },
  };
}

export async function projectZip(spec:AppSpec, name:string) {
  const key = `react-app:${name}`;
  const app = spec.program ? reactFiles(spec.program,key) :
    (await import('./export-calculator')).calculatorFiles(spec,key);
  const title = spec.title.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const files: Record<string,string> = {
    ...app.files,
    'package.json': JSON.stringify({
      name:'standalone-react-app', version:'1.0.0', private:true, type:'module',
      scripts:{dev:'vite', build:'vite build', preview:'vite preview'},
      dependencies:{react:'18.3.1','react-dom':'18.3.1',...app.dependencies},
      devDependencies:{vite:'^6.4.1',...app.devDependencies},
    },null,2),
    'vite.config.js': `import { fileURLToPath } from 'node:url';
export default {
  base: './',
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
};
`,
    'index.html': `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
`,
    'src/main.jsx': `import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')).render(<App />);
`,
    '.npmrc': 'include=dev\n',
    '.gitignore': 'node_modules/\ndist/\n.env*\n',
    'README.md': `# 独立 React 应用

使用 Node.js 22 和 npm。解压后在包含 package.json 的目录执行：

    npm install
    npm run dev

在浏览器打开终端显示的本地地址。不要直接双击 index.html。

## 修改与部署

入口为 src/main.jsx，应用组件为 src/App.jsx，样式为 src/styles.css。
${spec.program ? '进度逻辑在 src/useProgress.js。' : '计算器配置在 src/calculator.json，计算引擎在 src/lib/spec.ts。'}
运行 npm run build 后，将 dist 目录中的文件部署到静态站点；npm run preview 可本地检查构建结果。

该工程无需原平台、账号或 API 密钥。进度独立保存在当前浏览器，不包含原账号的数据、历史版本或云端同步。运行他人生成的源码前请先检查代码。
`,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([path,text])=>[path,strToU8(text)])));
}

export async function downloadProject(spec:AppSpec,name:string) {
  const bytes = await projectZip(spec,name);
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/zip'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name.replace(/[^\p{L}\p{N}_-]+/gu,'-').slice(0,64) || 'app'}-react.zip`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
