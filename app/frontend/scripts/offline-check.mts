/** Run: node --experimental-strip-types scripts/offline-check.mts */
import { matchTemplate, offlineSpec } from '../src/lib/offline-agent.ts';
import { defaultValues, resolveApp } from '../src/lib/spec.ts';

const cases: [string, string][] = [
  ['一个能算房贷月供的计算器，带提前还款对比', 'loan'],
  ['每月定投 2000 元的复利计算器', 'savings'],
  ['输入长宽高算体积', 'volume'],
  ['根据身高体重算 BMI', 'bmi'],
  ['商品打折后多少钱', 'discount'],
  ['帮我做个奇怪的东西', 'generic'],
];

let failures = 0;
for (const [prompt, expected] of cases) {
  const key = matchTemplate(prompt).key;
  const spec = offlineSpec(prompt);
  const resolved = resolveApp(spec, defaultValues(spec), spec.loan?.method ?? 'equal_payment');
  const ok = key === expected && resolved.errors.length === 0 && resolved.outputs.every((o) => Number.isFinite(o.value));
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${prompt} -> ${key}  ${resolved.outputs.map((o) => `${o.label}=${o.formatted}`).join(' | ')} ${resolved.errors.join(';')}`);
}
console.log(failures ? `\n${failures} 项未通过` : '\n全部通过');
process.exit(failures ? 1 : 0);
