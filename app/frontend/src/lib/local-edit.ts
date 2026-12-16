/**
 * Rule-based spec editor used when the model is unreachable. It applies the
 * user's change request to the CURRENT spec (never regenerates it), so each
 * iteration produces a real, visible difference — or a clear error.
 */
import type { AppSpec, SpecInput, SpecOutput } from './spec.ts';

export interface LocalEditResult {
  spec: AppSpec;
  changes: string[];
}

export class LocalEditError extends Error {}

const LOAN_LABELS: Record<string, string> = {
  月供: 'payment',
  每月月供: 'payment',
  利息总额: 'total_interest',
  总利息: 'total_interest',
  还款总额: 'total_payment',
  节省利息: 'interest_saved',
  省息: 'interest_saved',
  还款期数: 'months',
};

const VERB_SET = '(?:改为|改成|换成|设为|设置为|调整为|调到|改到|=)';
const NUM = '(-?\\d+(?:\\.\\d+)?)';

function clean(text: string) {
  return text.replace(/[“”"「」『』'‘’]/g, '').replace(/^(把|将|让)/, '').replace(/的$/, '').trim();
}

function findInput(spec: AppSpec, name: string): SpecInput | undefined {
  const key = clean(name);
  if (!key) return undefined;
  return (
    spec.inputs.find((item) => item.label === key) ??
    spec.inputs.find((item) => item.label.includes(key) || key.includes(item.label))
  );
}

function findOutput(spec: AppSpec, name: string): SpecOutput | undefined {
  const key = clean(name);
  if (!key) return undefined;
  return (
    spec.outputs.find((item) => item.label === key) ??
    spec.outputs.find((item) => item.label.includes(key) || key.includes(item.label))
  );
}

/** Resolve a Chinese name to an expression usable inside a formula. */
function resolveTerm(spec: AppSpec, name: string): { expr: string; label: string } | null {
  const key = clean(name);
  const input = findInput(spec, key);
  if (input) return { expr: input.id, label: input.label };
  if (spec.kind === 'loan') {
    const loanKey = Object.keys(LOAN_LABELS).find((label) => key.includes(label));
    if (loanKey) return { expr: LOAN_LABELS[loanKey], label: loanKey };
  }
  const output = findOutput(spec, key);
  if (output) return { expr: `(${output.expr})`, label: output.label };
  return null;
}

function uniqueId(spec: AppSpec, prefix: string) {
  const used = new Set([...spec.inputs.map((item) => item.id), ...spec.outputs.map((item) => item.id)]);
  let index = 1;
  while (used.has(`${prefix}_${index}`)) index += 1;
  return `${prefix}_${index}`;
}

type Rule = (spec: AppSpec, clause: string) => string | null;

const RULES: Rule[] = [
  // 标题
  (spec, clause) => {
    const match = clause.match(new RegExp(`(?:标题|名字|名称|应用名)${VERB_SET}(.{1,30})$`));
    if (!match) return null;
    const title = clean(match[1]);
    if (!title) return null;
    spec.title = title;
    return `标题改为「${title}」`;
  },
  // 副标题
  (spec, clause) => {
    const match = clause.match(new RegExp(`(?:副标题|描述|简介|标语)${VERB_SET}(.{1,40})$`));
    if (!match) return null;
    spec.tagline = clean(match[1]);
    return `副标题改为「${spec.tagline}」`;
  },
  // 还款方式
  (spec, clause) => {
    if (!spec.loan || !/等额本金|等额本息/.test(clause)) return null;
    if (/切换|两种|支持|可选/.test(clause)) {
      spec.loan.allowMethodToggle = true;
      if (/等额本金/.test(clause) && /默认/.test(clause)) spec.loan.method = 'equal_principal';
      return '开启等额本息 / 等额本金切换';
    }
    spec.loan.method = /等额本金/.test(clause) ? 'equal_principal' : 'equal_payment';
    return `默认还款方式改为${spec.loan.method === 'equal_principal' ? '等额本金' : '等额本息'}`;
  },
  // 提前还款开关
  (spec, clause) => {
    if (!spec.loan || !/提前还款/.test(clause)) return null;
    if (/(去掉|删除|关闭|不要|隐藏|取消)/.test(clause)) {
      spec.loan.compareEarlyRepayment = false;
      return '关闭提前还款对比';
    }
    if (/(开启|打开|显示|加上|增加|恢复)/.test(clause) && /对比/.test(clause)) {
      spec.loan.compareEarlyRepayment = true;
      return '开启提前还款对比';
    }
    return null;
  },
  // 默认值
  (spec, clause) => {
    const match = clause.match(new RegExp(`(.+?)的?默认值?${VERB_SET}?\\s*${NUM}`));
    if (!match) return null;
    const input = findInput(spec, match[1]);
    if (!input) return null;
    const value = Number(match[2]);
    input.default = value;
    if (value < input.min) input.min = value;
    if (value > input.max) input.max = value;
    return `「${input.label}」默认值改为 ${value}`;
  },
  // 上下限
  (spec, clause) => {
    const match = clause.match(new RegExp(`(.+?)的?(最大值?|上限|最小值?|下限)${VERB_SET}?\\s*${NUM}`));
    if (!match) return null;
    const input = findInput(spec, match[1]);
    if (!input) return null;
    const value = Number(match[3]);
    const isMax = /最大|上限/.test(match[2]);
    if (isMax) {
      if (value <= input.min) throw new LocalEditError(`「${input.label}」上限必须大于下限 ${input.min}`);
      input.max = value;
      input.default = Math.min(input.default, value);
    } else {
      if (value >= input.max) throw new LocalEditError(`「${input.label}」下限必须小于上限 ${input.max}`);
      input.min = value;
      input.default = Math.max(input.default, value);
    }
    return `「${input.label}」${isMax ? '上限' : '下限'}改为 ${value}`;
  },
  // 小数位
  (spec, clause) => {
    const match = clause.match(/保留\s*(\d)\s*位小数/);
    if (!match) return null;
    const decimals = Math.min(Number(match[1]), 6);
    spec.outputs.forEach((item) => {
      item.decimals = decimals;
    });
    return `结果统一保留 ${decimals} 位小数`;
  },
  // 新增输入项
  (spec, clause) => {
    const match = clause.match(/(?:增加|添加|新增|加上|加入|加)(?:一个|一项|个)?(.{1,12}?)(?:的)?(?:输入项|输入框|输入|参数|字段)/);
    if (!match) return null;
    const label = clean(match[1]);
    if (!label) return null;
    if (findInput(spec, label)?.label === label) return `「${label}」输入项已存在`;
    const money = /收入|工资|金额|费用|价格|成本|预算|元|租金|支出/.test(label);
    const defaultMatch = clause.match(new RegExp(`默认值?\\s*${NUM}`));
    const fallback = money ? 10000 : 1;
    const value = defaultMatch ? Number(defaultMatch[1]) : fallback;
    const max = Math.max(Math.abs(value) * 10, money ? 100000 : 100);
    spec.inputs.push({
      id: uniqueId(spec, 'field'),
      label,
      type: 'number',
      default: value,
      min: 0,
      max,
      step: money ? 100 : 1,
      unit: money ? '元' : undefined,
    });
    return `新增输入项「${label}」（默认 ${value}）`;
  },
  // 占比
  (spec, clause) => {
    const match = clause.match(/(?:显示|计算|增加|添加|算出?)?(.{1,12}?)占(.{1,12}?)的?(?:比例|百分比|比重|占比)/);
    if (!match) return null;
    const part = resolveTerm(spec, match[1].replace(/^(显示|计算|增加|添加|算出?)/, ''));
    const whole = resolveTerm(spec, match[2]);
    if (!part || !whole) {
      throw new LocalEditError(`找不到「${!part ? clean(match[1]) : clean(match[2])}」，请先增加对应的输入项`);
    }
    // A ratio's denominator must never reach 0, so raise an input divisor's lower bound.
    const divisor = spec.inputs.find((item) => item.id === whole.expr);
    if (divisor && divisor.min <= 0) {
      divisor.min = divisor.step > 0 ? divisor.step : 1;
      divisor.default = Math.max(divisor.default, divisor.min);
    }
    spec.outputs.push({
      id: uniqueId(spec, 'ratio'),
      label: `${part.label}占${whole.label}比例`,
      expr: `${part.expr} / ${whole.expr} * 100`,
      format: 'percent',
      decimals: 2,
      emphasis: false,
      hint: `${part.label} ÷ ${whole.label} × 100%`,
    });
    return `新增结果「${part.label}占${whole.label}比例」`;
  },
  // 删除结果
  (spec, clause) => {
    const match = clause.match(/(?:去掉|删除|删掉|移除|隐藏|不要)(.{1,12})/);
    if (!match) return null;
    const output = findOutput(spec, match[1]);
    if (output) {
      if (spec.outputs.length <= 1) throw new LocalEditError('至少需要保留一个结果指标');
      spec.outputs = spec.outputs.filter((item) => item !== output);
      return `删除结果「${output.label}」`;
    }
    if (/图表|图/.test(match[1]) && spec.chart) {
      spec.chart = null;
      return '删除结果图表';
    }
    return null;
  },
];

export const LOCAL_EDIT_EXAMPLES = [
  '把标题改成我的房贷助手',
  '增加一个每月收入输入项',
  '显示月供占每月收入的比例',
  '年利率默认值改为 4.1',
  '改为等额本金',
  '去掉利息总额',
  '保留 0 位小数',
];

export function applyLocalEdits(source: AppSpec, instruction: string): LocalEditResult {
  const spec: AppSpec = JSON.parse(JSON.stringify(source));
  const clauses = instruction
    .split(/[，,；;。\n]|并且|同时|然后|再|并/)
    .map((item) => item.trim())
    .filter(Boolean);
  const changes: string[] = [];
  clauses.forEach((clause) => {
    for (const rule of RULES) {
      const change = rule(spec, clause);
      if (change) {
        changes.push(change);
        break;
      }
    }
  });
  if (!changes.length) {
    throw new LocalEditError(
      `本地规则没能理解这条修改。可以这样说：${LOCAL_EDIT_EXAMPLES.slice(0, 4).join('／')}`,
    );
  }
  return { spec, changes };
}
