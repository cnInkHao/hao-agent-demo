import type {AppSpec} from './spec';
import {studio, errorMessage, type Blueprint} from './atoms-store';
import {artifact, recolor, palette} from './react-examples';
import {trialRun} from './react-frame';

export async function buildReact(prompt:string, drill:boolean, report:(stage:string,detail:string)=>void, base?:AppSpec, instruction='') {
  const edited=base&&recolor(base,instruction);
  if (edited?.program) {
    await trialRun(edited.program);
    return edited;
  }
  let plan: Blueprint | undefined;
  if (!base && !drill) plan = await studio.plan(prompt).catch(() => undefined);
  report('spec',plan ? [plan.summary,...plan.checks].join(' · ') : '直接根据需求构建 React 应用');
  let source = base?.program?.source ?? '';
  let error = '';
  let alternate = false;
  let repairs = 0;
  const failures: string[] = [];
  // 服务故障只切换一次，不消耗源码修复次数。
  for (let attempt=0; !drill && attempt<3; attempt++) {
    const phase = `${alternate ? '备用模型' : '模型'}${repairs ? `修复 ${repairs}/2` : '构建'}`;
    const start = Date.now();
    const update = () => report('building', `${phase} · 已等待 ${Math.floor((Date.now()-start)/1000)} 秒`);
    update();
    const timer = setInterval(update, 1000);
    let received = false;
    try {
      const result = await studio.build({prompt,plan,source,instruction,error,alternate});
      clearInterval(timer);
      if (!result || typeof result !== 'object' || typeof result.source !== 'string') {
        throw Error('模型网关响应不完整，未收到有效源码');
      }
      received = true;
      source = result.source;
      if ('failure' in result) throw Error(result.failure);
      if (source.trim() === base?.program?.source.trim()) throw Error('源码未发生变化');
      if (!result.model || result.model === 'local-react') throw Error('后端未返回有效的模型生成结果');
      const spec = artifact(result.title,result.tagline,source,result.steps,result.model,{...palette,...base?.program?.theme});
      if (!result.checks?.length) throw Error('后端未返回执行沙箱验收结果，请检查服务版本');
      report('check',`后端沙箱通过：${result.checks.join('、')}，正在验证浏览器交互`);
      await trialRun(spec.program!);
      report('verified',`后端沙箱通过：${result.checks.join('、')} · 浏览器交互通过`);
      return spec;
    } catch (issue) {
      const detail = String(errorMessage(issue)).slice(0,1000);
      const err = issue as {response?:{status:number};status?:number;code?:string};
      const status = err?.response?.status ?? err?.status ?? 0;
      failures.push(`${phase}：${detail.slice(0,160)}`);
      if (!received && ([400,401,403,422,429].includes(status) || /余额|限流|额度/.test(detail))) break;
      const transient = !received && ([408,503,504,524].includes(status) || /超时|time.?out|timed out|不可用|Network Error|ECONNABORTED|网关响应|JSON.parse|unexpected token/i.test(`${detail} ${err?.code}`));
      if (transient && !alternate) {
        alternate = true;
        continue;
      }
      if (repairs >= 2 || (transient && failures.length >= 3)) break;
      repairs++;
      error = detail;
      alternate = !alternate;
    } finally { clearInterval(timer); }
  }
  const reason = drill ? '故障演练' : failures.join('；');
  throw Error(`${reason}。${base?'无法完成修改，保留原版':'生成未通过，未使用本地示例'}`);
}
