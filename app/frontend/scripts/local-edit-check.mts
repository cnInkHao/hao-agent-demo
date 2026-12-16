// Local iteration rules: each instruction must produce a real, computable change.
import { BUILTIN_MORTGAGE_SPEC } from '../src/lib/builtin-spec.ts';
import { applyLocalEdits } from '../src/lib/local-edit.ts';
import { runSelfCheck } from '../src/lib/self-check.ts';
import { defaultValues, resolveApp } from '../src/lib/spec.ts';

let failed = 0;
const expect = (name: string, ok: boolean, info = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${info}`);
  if (!ok) failed += 1;
};

const base = BUILTIN_MORTGAGE_SPEC;

const r1 = applyLocalEdits(base, '把标题改成我的房贷助手');
expect('改标题', r1.spec.title === '我的房贷助手', r1.changes.join('；'));

const r2 = applyLocalEdits(base, '增加一个每月收入输入项，显示月供占每月收入的比例');
const ratio = r2.spec.outputs.find((item) => item.label.includes('比例'));
const resolved = resolveApp(r2.spec, defaultValues(r2.spec), 'equal_payment');
const ratioValue = resolved.outputs.find((item) => item.id === ratio?.id)?.value ?? NaN;
const payment = resolved.outputs.find((item) => item.id === 'monthly_payment')?.value ?? NaN;
expect('新增输入 + 占比结果', r2.spec.inputs.length === base.inputs.length + 1 && Boolean(ratio), r2.changes.join('；'));
expect('占比由代码计算正确', Math.abs(ratioValue - (payment / 10000) * 100) < 1e-6, `${ratioValue.toFixed(2)}%`);
expect('修改后自检通过', runSelfCheck(r2.spec).issues.length === 0, runSelfCheck(r2.spec).issues.join('；'));

const r3 = applyLocalEdits(base, '年利率默认值改为 4.1');
expect('改默认值', r3.spec.inputs.find((item) => item.id === 'annual_rate')?.default === 4.1, r3.changes.join('；'));

const r4 = applyLocalEdits(base, '改为等额本金');
expect('改还款方式', r4.spec.loan?.method === 'equal_principal', r4.changes.join('；'));

const r5 = applyLocalEdits(base, '去掉利息总额');
expect('删除结果', !r5.spec.outputs.some((item) => item.label === '利息总额'), r5.changes.join('；'));

const r6 = applyLocalEdits(base, '保留 0 位小数');
expect('统一小数位', r6.spec.outputs.every((item) => item.decimals === 0), r6.changes.join('；'));

expect('原规格未被修改', base.title === '房贷月供计算器' && base.outputs.length === 5);

let rejected = false;
try {
  applyLocalEdits(base, '让它更好看一点');
} catch (error) {
  rejected = true;
  console.log('      ', (error as Error).message);
}
expect('无法理解的指令明确报错', rejected);

console.log(failed ? `\n${failed} 项失败` : '\n全部通过');
process.exit(failed ? 1 : 0);
