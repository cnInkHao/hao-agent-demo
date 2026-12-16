// Runtime self-check tests: every built-in / offline template must pass, a broken spec must fail.
import { offlineSpec } from '../src/lib/offline-agent.ts';
import { runSelfCheck } from '../src/lib/self-check.ts';
import type { AppSpec } from '../src/lib/spec.ts';

let failed = 0;
const expect = (name: string, ok: boolean, info = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${info}`);
  if (!ok) failed += 1;
};

['房贷月供计算器带提前还款', '每月定投复利', '房间长宽高体积', 'BMI 计算', '打折优惠计算', '随便什么'].forEach((prompt) => {
  const result = runSelfCheck(offlineSpec(prompt));
  expect(`模板「${prompt}」自检`, result.issues.length === 0, `${result.passed}/${result.total} ${result.issues.join('；')}`);
});

const broken = offlineSpec('BMI 计算') as AppSpec;
const bad: AppSpec = {
  ...broken,
  outputs: [{ ...broken.outputs[0], expr: `1 / (${broken.inputs[0].id} - ${broken.inputs[0].id})` }],
};
const badResult = runSelfCheck(bad);
expect('除零公式被自检拦截', badResult.issues.length > 0, badResult.issues.join('；'));

console.log(failed ? `\n${failed} 项失败` : '\n全部通过');
process.exit(failed ? 1 : 0);
