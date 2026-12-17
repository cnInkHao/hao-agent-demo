import {studio, errorMessage, type Blueprint} from './atoms-store';
import {artifact, example, recolor, palette} from './react-examples';
import {trialRun} from './react-frame';
import type {AppSpec} from './spec';

export async function buildReact(prompt:string, drill:boolean, report:(stage:string,detail:string)=>void, base?:AppSpec, instruction='') {
  const edited=base&&recolor(base,instruction);
  if(edited?.program){
    await trialRun(edited.program);
    return edited;
  }
  let plan:Blueprint|undefined;
  if(!base&&!drill){
    try{plan=await studio.plan(prompt)}catch{plan=undefined}
  }
  report('spec',plan?[plan.summary,...plan.checks].join(' · '):'直接根据需求构建 React 应用');
  let source=base?.program?.source||'', error='';
  for(let pass=0;pass<3&&!drill;pass++){
    try{
      const result=await studio.build({prompt,plan,source,instruction,error});
      source=result.source;
      if(source.trim()===base?.program?.source.trim())throw Error('源码未发生变化');
      const spec=artifact(result.title,result.tagline,source,result.steps,'claude-opus-5-5',{...palette,...base?.program?.theme});
      report('check','正在编译并验证交互');
      await trialRun(spec.program!);
      return spec;
    }catch(issue){
      error=String(errorMessage(issue)).slice(0,1000);
      const status=(issue as {response?:{status:number}}).response?.status;
      if(status===503||status===429||/超时|timeout|余额|不可用|Network Error/.test(error))break;
      if(pass<2)report('check',`第 ${pass+1} 次修复：${error}`);
    }
  }
  const reason=drill?'故障演练':error;
  const fallback=!base&&example(prompt);
  if(!fallback?.program)throw Error(`${reason}。${base?'无法完成修改，保留原版':'当前需求没有本地示例，请在模型可用后重试'}`);
  report('check',`${reason}，试运行本地示例`);
  await trialRun(fallback.program);
  return fallback;
}
