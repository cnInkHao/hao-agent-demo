import { build } from 'vite';
import { fileURLToPath } from 'node:url';
const path = name => fileURLToPath(new URL(name, import.meta.url));
await build({
  configFile:false,
  define:{'process.env.NODE_ENV':'"development"'},
  build:{
    outDir:path('../../backend/services'), emptyOutDir:false, copyPublicDir:false,
    lib:{entry:path('./sandbox-entry.js'),name:'Runner',formats:['iife'],fileName:()=> 'react_runner.js'},
    minify:'esbuild', target:'es2020',
  },
});
