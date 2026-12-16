import { defaultValues, resolveApp, type AppSpec } from './spec.ts';

export interface SelfCheckResult {
  passed: number;
  total: number;
  issues: string[];
}

/**
 * Runtime self-check: verifies the spec structure and evaluates every output
 * with default, all-minimum and all-maximum inputs. Purely deterministic code.
 */
export function runSelfCheck(spec: AppSpec): SelfCheckResult {
  const issues: string[] = [];
  let passed = 0;
  let total = 0;

  total += 1;
  const ids = [...spec.inputs.map((item) => item.id), ...spec.outputs.map((item) => item.id)];
  const duplicated = ids.filter((item, index) => ids.indexOf(item) !== index);
  const badRange = spec.inputs.filter((item) => !(item.min <= item.default && item.default <= item.max));
  if (!spec.outputs.length) issues.push('结构：没有任何结果指标');
  else if (duplicated.length) issues.push(`结构：字段重复 ${duplicated.join('、')}`);
  else if (badRange.length) issues.push(`结构：${badRange.map((item) => item.label).join('、')} 默认值超出范围`);
  else passed += 1;

  const method = spec.loan?.method ?? 'equal_payment';
  const scenarios = [
    { name: '默认值', values: defaultValues(spec) },
    { name: '全部取最小值', values: Object.fromEntries(spec.inputs.map((item) => [item.id, item.min])) },
    { name: '全部取最大值', values: Object.fromEntries(spec.inputs.map((item) => [item.id, item.max])) },
  ];
  scenarios.forEach((scenario) => {
    total += 1;
    try {
      const resolved = resolveApp(spec, scenario.values, method);
      const broken = resolved.outputs.filter((item) => !Number.isFinite(item.value));
      if (!resolved.errors.length && !broken.length) {
        passed += 1;
      } else {
        const reason = resolved.errors[0] ?? `${broken.map((item) => item.label).join('、')} 无法计算`;
        issues.push(`${scenario.name}：${reason}`);
      }
    } catch (error) {
      issues.push(`${scenario.name}：${error instanceof Error ? error.message : '求值异常'}`);
    }
  });

  return { passed, total, issues };
}
