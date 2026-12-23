import type {AppSpec} from './spec';
import {studio, errorMessage, type Blueprint} from './atoms-store';
import {artifact, example, recolor, palette} from './react-examples';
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
  while (!drill) {
    const phase = `${alternate ? '备用模型' : '模型'}${repairs ? `修复 ${repairs}/2` : '构建'}`;
    const start = Date.now();
    const update = () => report('building', `${phase} · 已等待 ${Math.floor((Date.now()-start)/1000)} 秒`);
    update();
    const timer = setInterval(update, 1000);
    let received = false;
    try {
      const result = await studio.build({prompt,plan,source,instruction,error,alternate});
      clearInterval(timer);
      received = true;
      source = result.source;
      if (source.trim() === base?.program?.source.trim()) throw Error('源码未发生变化');
      const spec = artifact(result.title,result.tagline,source,result.steps,result.model || 'claude-opus-5-5',{...palette,...base?.program?.theme});
      report('check','正在编译并验证交互');
      await trialRun(spec.program!);
      return spec;
    } catch (issue) {
      const detail = String(errorMessage(issue)).slice(0,1000);
      const err = issue as {response?:{status:number};status?:number;code?:string};
      const status = err?.response?.status ?? err?.status ?? 0;
      failures.push(`${phase}：${detail.slice(0,160)}`);
      if (!received && ([400,401,403,422,429].includes(status) || /余额|限流|额度/.test(detail))) break;
      const transient = !received && ([408,503,504,524].includes(status) || /超时|time.?out|timed out|不可用|Network Error|ECONNABORTED/i.test(`${detail} ${err?.code}`));
      if (transient) {
        if (alternate) break;
        alternate = true;
        continue;
      }
      if (repairs >= 2) break;
      repairs++;
      error = detail;
      if (repairs === 2 || !received) alternate = true;
    } finally { clearInterval(timer); }
  }
  const reason = drill ? '故障演练' : failures.join('；');
  const fallback = !base && example(prompt);
  if (!fallback?.program) throw Error(`${reason}。${base?'无法完成修改，保留原版':'当前需求没有本地示例，请稍后重试'}`);
  report('fallback',reason);
  await trialRun(fallback.program);
  return fallback;
}
