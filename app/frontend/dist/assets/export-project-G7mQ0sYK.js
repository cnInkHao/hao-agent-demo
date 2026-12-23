import{_ as Pr,p as zr}from"./index-GwHIsvJF.js";import"./ui-vendor-CLL_Mosx.js";import"./utils-vendor-BaDflaBt.js";import"./query-vendor-CX8qAA64.js";import"./router-vendor-DnN9WGrW.js";var E=Uint8Array,U=Uint16Array,sr=Int32Array,cr=new E([0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0,0,0,0]),ur=new E([0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13,0,0]),pr=new E([16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]),jr=function(r,e){for(var a=new U(31),n=0;n<31;++n)a[n]=e+=1<<r[n-1];for(var t=new sr(a[30]),n=1;n<30;++n)for(var v=a[n];v<a[n+1];++v)t[v]=v-a[n]<<5|n;return{b:a,r:t}},Er=jr(cr,2),Or=Er.b,vr=Er.r;Or[28]=258,vr[258]=28;var Cr=jr(ur,0),yr=Cr.r,or=new U(32768);for(var g=0;g<32768;++g){var J=(g&43690)>>1|(g&21845)<<1;J=(J&52428)>>2|(J&13107)<<2,J=(J&61680)>>4|(J&3855)<<4,or[g]=((J&65280)>>8|(J&255)<<8)>>1}var W=function(r,e,a){for(var n=r.length,t=0,v=new U(e);t<n;++t)r[t]&&++v[r[t]-1];var o=new U(e);for(t=1;t<e;++t)o[t]=o[t-1]+v[t-1]<<1;var i;if(a){i=new U(1<<e);var l=15-e;for(t=0;t<n;++t)if(r[t])for(var h=t<<4|r[t],f=e-r[t],s=o[r[t]-1]++<<f,w=s|(1<<f)-1;s<=w;++s)i[or[s]>>l]=h}else for(i=new U(n),t=0;t<n;++t)r[t]&&(i[t]=or[o[r[t]-1]++]>>15-r[t]);return i},q=new E(288);for(var g=0;g<144;++g)q[g]=8;for(var g=144;g<256;++g)q[g]=9;for(var g=256;g<280;++g)q[g]=7;for(var g=280;g<288;++g)q[g]=8;var X=new E(32);for(var g=0;g<32;++g)X[g]=5;var Dr=W(q,9,0),Ir=W(X,5,0),dr=function(r){return(r+7)/8|0},kr=function(r,e,a){return(a==null||a>r.length)&&(a=r.length),new E(r.subarray(e,a))},Nr=["unexpected EOF","invalid block type","invalid length/literal","invalid distance","stream finished","no stream handler",,"no callback","invalid UTF-8 data","extra field too long","date not in range 1980-2099","filename too long","stream finishing","invalid zip data"],b=function(r,e,a){var n=new Error(e||Nr[r]);if(n.code=r,Error.captureStackTrace&&Error.captureStackTrace(n,b),!a)throw n;return n},$=function(r,e,a){a<<=e&7;var n=e/8|0;r[n]|=a,r[n+1]|=a>>8},K=function(r,e,a){a<<=e&7;var n=e/8|0;r[n]|=a,r[n+1]|=a>>8,r[n+2]|=a>>16},tr=function(r,e){for(var a=[],n=0;n<r.length;++n)r[n]&&a.push({s:n,f:r[n]});var t=a.length,v=a.slice();if(!t)return{t:Rr,l:0};if(t==1){var o=new E(a[0].s+1);return o[a[0].s]=1,{t:o,l:1}}a.sort(function(k,F){return k.f-F.f}),a.push({s:-1,f:25001});var i=a[0],l=a[1],h=0,f=1,s=2;for(a[0]={s:-1,f:i.f+l.f,l:i,r:l};f!=t-1;)i=a[a[h].f<a[s].f?h++:s++],l=a[h!=f&&a[h].f<a[s].f?h++:s++],a[f++]={s:-1,f:i.f+l.f,l:i,r:l};for(var w=v[0].s,n=1;n<t;++n)v[n].s>w&&(w=v[n].s);var m=new U(w+1),y=fr(a[f-1],m,0);if(y>e){var n=0,p=0,d=y-e,C=1<<d;for(v.sort(function(F,x){return m[x.s]-m[F.s]||F.f-x.f});n<t;++n){var L=v[n].s;if(m[L]>e)p+=C-(1<<y-m[L]),m[L]=e;else break}for(p>>=d;p>0;){var D=v[n].s;m[D]<e?p-=1<<e-m[D]++-1:++n}for(;n>=0&&p;--n){var A=v[n].s;m[A]==e&&(--m[A],++p)}y=e}return{t:new E(m),l:y}},fr=function(r,e,a){return r.s==-1?Math.max(fr(r.l,e,a+1),fr(r.r,e,a+1)):e[r.s]=a},xr=function(r){for(var e=r.length;e&&!r[--e];);for(var a=new U(++e),n=0,t=r[0],v=1,o=function(l){a[n++]=l},i=1;i<=e;++i)if(r[i]==t&&i!=e)++v;else{if(!t&&v>2){for(;v>138;v-=138)o(32754);v>2&&(o(v>10?v-11<<5|28690:v-3<<5|12305),v=0)}else if(v>3){for(o(t),--v;v>6;v-=6)o(8304);v>2&&(o(v-3<<5|8208),v=0)}for(;v--;)o(t);v=1,t=r[i]}return{c:a.subarray(0,n),n:e}},Q=function(r,e){for(var a=0,n=0;n<e.length;++n)a+=r[n]*e[n];return a},Fr=function(r,e,a){var n=a.length,t=dr(e+2);r[t]=n&255,r[t+1]=n>>8,r[t+2]=r[t]^255,r[t+3]=r[t+1]^255;for(var v=0;v<n;++v)r[t+v+4]=a[v];return(t+4+n)*8},Ar=function(r,e,a,n,t,v,o,i,l,h,f){$(e,f++,a),++t[256];for(var s=tr(t,15),w=s.t,m=s.l,y=tr(v,15),p=y.t,d=y.l,C=xr(w),L=C.c,D=C.n,A=xr(p),k=A.c,F=A.n,x=new U(19),u=0;u<L.length;++u)++x[L[u]&31];for(var u=0;u<k.length;++u)++x[k[u]&31];for(var c=tr(x,7),R=c.t,H=c.l,T=19;T>4&&!R[pr[T-1]];--T);var V=h+5<<3,P=Q(t,q)+Q(v,X)+o,z=Q(t,w)+Q(v,p)+o+14+3*T+Q(x,R)+2*x[16]+3*x[17]+7*x[18];if(l>=0&&V<=P&&V<=z)return Fr(e,f,r.subarray(l,l+h));var I,S,O,B;if($(e,f,1+(z<P)),f+=2,z<P){I=W(w,m,0),S=w,O=W(p,d,0),B=p;var rr=W(R,H,0);$(e,f,D-257),$(e,f+5,F-1),$(e,f+10,T-4),f+=14;for(var u=0;u<T;++u)$(e,f+3*u,R[pr[u]]);f+=3*T;for(var N=[L,k],G=0;G<2;++G)for(var Y=N[G],u=0;u<Y.length;++u){var _=Y[u]&31;$(e,f,rr[_]),f+=R[_],_>15&&($(e,f,Y[u]>>5&127),f+=Y[u]>>12)}}else I=Dr,S=q,O=Ir,B=X;for(var u=0;u<i;++u){var j=n[u];if(j>255){var _=j>>18&31;K(e,f,I[_+257]),f+=S[_+257],_>7&&($(e,f,j>>23&31),f+=cr[_]);var Z=j&31;K(e,f,O[Z]),f+=B[Z],Z>3&&(K(e,f,j>>5&8191),f+=ur[Z])}else K(e,f,I[j]),f+=S[j]}return K(e,f,I[256]),f+S[256]},_r=new sr([65540,131080,131088,131104,262176,1048704,1048832,2114560,2117632]),Rr=new E(0),$r=function(r,e,a,n,t,v){var o=v.z||r.length,i=new E(n+o+5*(1+Math.ceil(o/7e3))+t),l=i.subarray(n,i.length-t),h=v.l,f=(v.r||0)&7;if(e){f&&(l[0]=v.r>>3);for(var s=_r[e-1],w=s>>13,m=s&8191,y=(1<<a)-1,p=v.p||new U(32768),d=v.h||new U(y+1),C=Math.ceil(a/3),L=2*C,D=function(nr){return(r[nr]^r[nr+1]<<C^r[nr+2]<<L)&y},A=new sr(25e3),k=new U(288),F=new U(32),x=0,u=0,c=v.i||0,R=0,H=v.w||0,T=0;c+2<o;++c){var V=D(c),P=c&32767,z=d[V];if(p[P]=z,d[V]=P,H<=c){var I=o-c;if((x>7e3||R>24576)&&(I>423||!h)){f=Ar(r,l,0,A,k,F,u,R,T,c-T,f),R=x=u=0,T=c;for(var S=0;S<286;++S)k[S]=0;for(var S=0;S<30;++S)F[S]=0}var O=2,B=0,rr=m,N=P-z&32767;if(I>2&&V==D(c-N))for(var G=Math.min(w,I)-1,Y=Math.min(32767,c),_=Math.min(258,I);N<=Y&&--rr&&P!=z;){if(r[c+O]==r[c+O-N]){for(var j=0;j<_&&r[c+j]==r[c+j-N];++j);if(j>O){if(O=j,B=N,j>G)break;for(var Z=Math.min(N,j-2),hr=0,S=0;S<Z;++S){var er=c-N+S&32767,Lr=p[er],gr=er-Lr&32767;gr>hr&&(hr=gr,z=er)}}}P=z,z=p[P],N+=P-z&32767}if(B){A[R++]=268435456|vr[O]<<18|yr[B];var wr=vr[O]&31,mr=yr[B]&31;u+=cr[wr]+ur[mr],++k[257+wr],++F[mr],H=c+O,++x}else A[R++]=r[c],++k[r[c]]}}for(c=Math.max(c,H);c<o;++c)A[R++]=r[c],++k[r[c]];f=Ar(r,l,h,A,k,F,u,R,T,c-T,f),h||(v.r=f&7|l[f/8|0]<<3,f-=7,v.h=d,v.p=p,v.i=c,v.w=H)}else{for(var c=v.w||0;c<o+h;c+=65535){var ar=c+65535;ar>=o&&(l[f/8|0]=h,ar=o),f=Fr(l,f+1,r.subarray(c,ar))}v.i=o}return kr(i,0,n+dr(f)+t)},Br=function(){for(var r=new Int32Array(256),e=0;e<256;++e){for(var a=e,n=9;--n;)a=(a&1&&-306674912)^a>>>1;r[e]=a}return r}(),Jr=function(){var r=-1;return{p:function(e){for(var a=r,n=0;n<e.length;++n)a=Br[a&255^e[n]]^a>>>8;r=a},d:function(){return~r}}},qr=function(r,e,a,n,t){if(!t&&(t={l:1},e.dictionary)){var v=e.dictionary.subarray(-32768),o=new E(v.length+r.length);o.set(v),o.set(r,v.length),r=o,t.w=v.length}return $r(r,e.level==null?6:e.level,e.mem==null?t.l?Math.ceil(Math.max(8,Math.min(13,Math.log(r.length)))*1.5):20:12+e.mem,a,n,t)},Tr=function(r,e){var a={};for(var n in r)a[n]=r[n];for(var n in e)a[n]=e[n];return a},M=function(r,e,a){for(;a;++e)r[e]=a,a>>>=8};function Hr(r,e){return qr(r,e||{},0,0)}var Ur=function(r,e,a,n){for(var t in r){var v=r[t],o=e+t,i=n;Array.isArray(v)&&(i=Tr(n,v[1]),v=v[0]),v instanceof E?a[o]=[v,i]:(a[o+="/"]=[new E(0),i],Ur(v,o,a,n))}},Sr=typeof TextEncoder<"u"&&new TextEncoder,Vr=typeof TextDecoder<"u"&&new TextDecoder,Yr=0;try{Vr.decode(Rr,{stream:!0}),Yr=1}catch{}function lr(r,e){var a;if(Sr)return Sr.encode(r);for(var n=r.length,t=new E(r.length+(r.length>>1)),v=0,o=function(h){t[v++]=h},a=0;a<n;++a){if(v+5>t.length){var i=new E(v+8+(n-a<<1));i.set(t),t=i}var l=r.charCodeAt(a);l<128||e?o(l):l<2048?(o(192|l>>6),o(128|l&63)):l>55295&&l<57344?(l=65536+(l&1047552)|r.charCodeAt(++a)&1023,o(240|l>>18),o(128|l>>12&63),o(128|l>>6&63),o(128|l&63)):(o(224|l>>12),o(128|l>>6&63),o(128|l&63))}return kr(t,0,v)}var ir=function(r){var e=0;if(r)for(var a in r){var n=r[a].length;n>65535&&b(9),e+=n+4}return e},Mr=function(r,e,a,n,t,v,o,i){var l=n.length,h=a.extra,f=i&&i.length,s=ir(h);M(r,e,o!=null?33639248:67324752),e+=4,o!=null&&(r[e++]=20,r[e++]=a.os),r[e]=20,e+=2,r[e++]=a.flag<<1|(v<0&&8),r[e++]=t&&8,r[e++]=a.compression&255,r[e++]=a.compression>>8;var w=new Date(a.mtime==null?Date.now():a.mtime),m=w.getFullYear()-1980;if((m<0||m>119)&&b(10),M(r,e,m<<25|w.getMonth()+1<<21|w.getDate()<<16|w.getHours()<<11|w.getMinutes()<<5|w.getSeconds()>>1),e+=4,v!=-1&&(M(r,e,a.crc),M(r,e+4,v<0?-v-2:v),M(r,e+8,a.size)),M(r,e+12,l),M(r,e+14,s),e+=16,o!=null&&(M(r,e,f),M(r,e+6,a.attrs),M(r,e+10,o),e+=14),r.set(n,e),e+=l,s)for(var y in h){var p=h[y],d=p.length;M(r,e,+y),M(r,e+2,d),r.set(p,e+4),e+=4+d}return f&&(r.set(i,e),e+=f),e},Zr=function(r,e,a,n,t){M(r,e,101010256),M(r,e+8,a),M(r,e+10,a),M(r,e+12,n),M(r,e+16,t)};function Gr(r,e){e||(e={});var a={},n=[];Ur(r,"",a,e);var t=0,v=0;for(var o in a){var i=a[o],l=i[0],h=i[1],f=h.level==0?0:8,s=lr(o),w=s.length,m=h.comment,y=m&&lr(m),p=y&&y.length,d=ir(h.extra);w>65535&&b(11);var C=f?Hr(l,h):l,L=C.length,D=Jr();D.p(l),n.push(Tr(h,{size:l.length,crc:D.d(),c:C,f:s,m:y,u:w!=o.length||y&&m.length!=p,o:t,compression:f})),t+=30+w+d+L,v+=76+2*(w+d)+(p||0)+L}for(var A=new E(v+22),k=t,F=v-t,x=0;x<n.length;++x){var s=n[x];Mr(A,s.o,s,s.f,s.u,s.c.length);var u=30+s.f.length+ir(s.extra);A.set(s.c,s.o+u),Mr(A,t,s,s.f,s.u,s.c.length,s.o,s.m),t+=16+u+(s.m?s.m.length:0)}return Zr(A,t,n.length,F,k),A}function Kr(r,e){return{dependencies:{},devDependencies:{},files:{"src/App.jsx":`import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useProgress } from './useProgress';

${r.source}

export default App;
`,"src/styles.css":zr(r.theme),"src/useProgress.js":`import { useState, useLayoutEffect } from 'react';

const key = ${JSON.stringify(e)};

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
`}}}async function Qr(r,e){const a=`react-app:${e}`,n=r.program?Kr(r.program,a):(await Pr(async()=>{const{calculatorFiles:o}=await import("./export-calculator-DugVjTx_.js");return{calculatorFiles:o}},[])).calculatorFiles(r,a),t=r.title.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"),v={...n.files,"package.json":JSON.stringify({name:"standalone-react-app",version:"1.0.0",private:!0,type:"module",scripts:{dev:"vite",build:"vite build",preview:"vite preview"},dependencies:{react:"18.3.1","react-dom":"18.3.1",...n.dependencies},devDependencies:{vite:"^6.4.1",...n.devDependencies}},null,2),"vite.config.js":`import { fileURLToPath } from 'node:url';
export default {
  base: './',
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
};
`,"index.html":`<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${t}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"><\/script>
  </body>
</html>
`,"src/main.jsx":`import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')).render(<App />);
`,".npmrc":`include=dev
`,".gitignore":`node_modules/
dist/
.env*
`,"README.md":`# 独立 React 应用

使用 Node.js 22 和 npm。解压后在包含 package.json 的目录执行：

    npm install
    npm run dev

在浏览器打开终端显示的本地地址。不要直接双击 index.html。

## 修改与部署

入口为 src/main.jsx，应用组件为 src/App.jsx，样式为 src/styles.css。
${r.program?"进度逻辑在 src/useProgress.js。":"计算器配置在 src/calculator.json，计算引擎在 src/lib/spec.ts。"}
运行 npm run build 后，将 dist 目录中的文件部署到静态站点；npm run preview 可本地检查构建结果。

该工程无需原平台、账号或 API 密钥。进度独立保存在当前浏览器，不包含原账号的数据、历史版本或云端同步。运行他人生成的源码前请先检查代码。
`};return Gr(Object.fromEntries(Object.entries(v).map(([o,i])=>[o,lr(i)])))}async function ae(r,e){const a=await Qr(r,e),n=URL.createObjectURL(new Blob([new Uint8Array(a)],{type:"application/zip"})),t=document.createElement("a");t.href=n,t.download=`${e.replace(/[^\p{L}\p{N}_-]+/gu,"-").slice(0,64)||"app"}-react.zip`,document.body.appendChild(t),t.click(),t.remove(),setTimeout(()=>URL.revokeObjectURL(n),3e4)}export{ae as downloadProject,Qr as projectZip};
