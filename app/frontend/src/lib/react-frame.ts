import react from '../../node_modules/react/umd/react.production.min.js?raw';
import dom from '../../node_modules/react-dom/umd/react-dom.production.min.js?raw';
import { transform } from 'sucrase';
import {programStyles} from './program-styles';
import type { Program } from './spec';

function encode(value:unknown){return JSON.stringify(value).replace(/</g,'\\u003c')}
export function previewDocument(program:Program,state:unknown=null,trial=false){
  const {source,theme,steps}=program;
  if(!/\buseProgress\s*\(/.test(source)||!source.includes('App')||/\b(?:eval|fetch|import|export|XMLHttpRequest|WebSocket|localStorage|sessionStorage|location|postMessage|parent|top\.window)\b|while\s*\(\s*true\s*\)/.test(source))throw Error('请使用独立 App 组件、useProgress 和本地交互，不引入外部资源');
  const code=transform(source,{transforms:['jsx'],production:true}).code.replace(/<\/script/gi,'<\\/script');
  const styles = programStyles(theme);
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'; connect-src 'none'"><style>
  ${styles}</style></head><body><div id="root"></div>
  <script>${react}\n</script><script>${dom}\n</script><script>
  const send=(type,data)=>parent.postMessage({type,data},'*');
  const fail=e=>send('fault',String(e.message||e).slice(0,500));
  window.onerror=(m)=>fail(m);onunhandledrejection=e=>fail(e.reason);
  const {useState,useEffect,useMemo,useCallback,useRef}=React;
  const restored=${encode(state)},steps=${encode(trial?steps:[])};
  let current,initial;
  function useProgress(seed){
    const pair=useState(()=>({...seed,...(restored||{})}));
    React.useLayoutEffect(()=>{current=JSON.stringify(pair[0]);if(initial===undefined)initial=current;else if(!steps.length)send('progress',current)},[pair[0]]);
    return pair;
  }
  </script><script>(()=>{
  ${code}
  const root=document.getElementById('root');
  ReactDOM.flushSync(()=>ReactDOM.createRoot(root).render(React.createElement(App)));
  const wait=()=>new Promise(r=>setTimeout(r,90));
  (async()=>{
    if(steps.length)await wait();
    if(!root.firstElementChild||!initial)throw Error('组件没有渲染或没有持久化状态');
    send('height',root.offsetHeight);
    new ResizeObserver(()=>send('height',root.offsetHeight)).observe(root);
    const before=root.innerHTML;
    const game=steps.some(s=>s.action==='swipe');
    const tasks=steps.some(s=>s.selector==='[data-test=task-input]') && steps.length===7;
    let checked=false, present=false, label='';
    for(const s of steps){
      const prior=current, oldHTML=root.innerHTML;
      if(s.action==='key')window.dispatchEvent(new KeyboardEvent('keydown',{key:s.value,code:s.value,bubbles:true}));
      else {
        const el=root.querySelector(s.selector);if(!el || el.disabled)throw Error('找不到可用控件：'+s.selector);
        if(s.action==='swipe'){
          const dispatch=(type,x)=>{
            const event=new Event(type,{bubbles:true,cancelable:true});
            const point={clientX:x,clientY:120,pageX:x,pageY:120};
            Object.assign(event,{touches:type==='touchstart'?[point]:[],changedTouches:[point]});
            el.dispatchEvent(event);
          };
          dispatch('touchstart',180);await wait();dispatch('touchend',40);
        }else if(s.action==='click')el.click();else{
          Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,s.value);
          el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));
        }
      }await wait();
      if(game){
        const {board,score}=JSON.parse(current);
        const restart=s.action==='click';
        if(prior===current || root.innerHTML===oldHTML || board.flat().filter(Boolean).length!==2 || (restart?score!==0:!(score>0)))throw Error('浏览器棋盘操作失败：'+(s.value||'重开'));
      }
      if(tasks){
        if(s.action==='input'){label=s.value;continue;}
        if(s.selector==='[data-test=task-add]')present=true;
        if(s.selector==='[data-test=task-toggle]')checked=!checked;
        if(s.selector==='[data-test=task-delete]')present=false;
        const box=root.querySelector('[data-test=task-toggle]');
        const count=root.querySelector('[data-test=remaining]');
        if(prior===current || root.textContent.includes(label)!==present || current.includes(label)!==present || Boolean(box)!==present || (box && box.checked!==checked) || (count && count.textContent.trim()!==String(Number(present&&!checked))))throw Error('浏览器清单操作失败：'+s.selector);
      }
    }
    if(steps.length&&(initial===current||before===root.innerHTML))throw Error('测试动作没有同时改变界面与业务状态');
    send('ready',true);
  })().catch(fail);
  })()</script></body></html>`;
}

export function trialRun(program:Program, state:unknown=null){
  return new Promise<void>((resolve,reject)=>{
    const frame=document.createElement('iframe');
    frame.sandbox.add('allow-scripts');frame.style.cssText='position:fixed;left:-2000px;width:600px;visibility:hidden';
    frame.srcdoc=previewDocument(program,state,true);
    const finish=(reason?:string)=>{
      clearTimeout(timer);window.removeEventListener('message',accept);frame.remove();
      if(reason)reject(Error(reason));else resolve();
    };
    function accept(e:MessageEvent){
      if(e.source!==frame.contentWindow)return;
      if(e.data?.type==='fault')finish(String(e.data.data));
      if(e.data?.type==='ready')finish();
    }
    const timer=setTimeout(()=>finish('预览自检超时'),6000);
    window.addEventListener('message',accept);document.body.appendChild(frame);
  });
}
