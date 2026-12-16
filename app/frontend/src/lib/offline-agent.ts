/**
 * Local rule-based agent used when the model is unreachable (no quota, error,
 * network down). It matches the request against deterministic templates; all
 * numbers are still computed by the code engine in `spec.ts`, never invented.
 */
import { BUILTIN_MORTGAGE_SPEC } from './builtin-spec.ts';
import type { AppSpec, SpecPlan } from './spec';

export const OFFLINE_MODEL = 'offline-rules';

interface Template {
  key: string;
  match: RegExp;
  plan: Omit<SpecPlan, 'notes'>;
  build: (prompt: string) => AppSpec;
}

const base = {
  version: 1,
  currency: '¥',
  chart: null,
  loan: null,
  model: OFFLINE_MODEL,
} as const;

const TEMPLATES: Template[] = [
  {
    key: 'loan',
    match: /房贷|贷款|月供|按揭|提前还款|还款|车贷/,
    plan: {
      title: '房贷月供',
      kind: 'loan',
      category: '房产金融',
      summary: '计算月供、利息总额，并对比提前还款节省的利息与缩短的期限。',
      modules: ['贷款参数录入', '还款方式切换', '提前还款对比', '剩余本金走势', '逐年摊还明细'],
    },
    build: (prompt) => {
      const spec: AppSpec = JSON.parse(JSON.stringify(BUILTIN_MORTGAGE_SPEC));
      spec.model = OFFLINE_MODEL;
      if (spec.loan && /等额本金/.test(prompt)) spec.loan.method = 'equal_principal';
      return spec;
    },
  },
  {
    key: 'savings',
    match: /定投|复利|存款|储蓄|理财|收益|养老|攒钱|投资/,
    plan: {
      title: '复利定投',
      kind: 'savings',
      category: '储蓄理财',
      summary: '按月复利计算一次性本金加每月定投的期末总额、累计投入与收益。',
      modules: ['初始本金与月投入', '年化收益率', '投资年限', '收益拆分', '年限走势图'],
    },
    build: () => ({
      ...base,
      kind: 'savings',
      title: '复利定投计算器',
      tagline: '看清时间和复利带来的收益',
      icon: '📈',
      category: '储蓄理财',
      inputs: [
        { id: 'initial', label: '初始本金', type: 'slider', default: 10000, min: 0, max: 1000000, step: 1000, unit: '元' },
        { id: 'monthly', label: '每月投入', type: 'slider', default: 2000, min: 0, max: 50000, step: 100, unit: '元' },
        { id: 'rate', label: '年化收益率', type: 'number', default: 4, min: 0, max: 30, step: 0.1, unit: '%' },
        { id: 'years', label: '投资年限', type: 'slider', default: 10, min: 1, max: 50, step: 1, unit: '年' },
      ],
      outputs: [
        { id: 'final_total', label: '期末总额', expr: 'fv(initial, rate, years, 12) + fv_series(monthly, rate, years * 12)', format: 'currency', decimals: 2, emphasis: true, hint: '按月复利计算' },
        { id: 'invested', label: '累计投入', expr: 'initial + monthly * years * 12', format: 'currency', decimals: 0, emphasis: false, hint: '本金与定投之和' },
        { id: 'gain', label: '累计收益', expr: 'fv(initial, rate, years, 12) + fv_series(monthly, rate, years * 12) - (initial + monthly * years * 12)', format: 'currency', decimals: 2, emphasis: true, hint: '期末总额减累计投入' },
      ],
      chart: {
        mode: 'sweep',
        title: '不同年限的期末总额',
        xLabel: '投资年限',
        yLabel: '金额（元）',
        xInput: 'years',
        series: [
          { label: '期末总额', expr: 'fv(initial, rate, years, 12) + fv_series(monthly, rate, years * 12)' },
          { label: '累计投入', expr: 'initial + monthly * years * 12' },
        ],
      },
      insights: ['收益率越高、年限越长，复利效应越明显。', '每月定投能平滑入场时点带来的波动。'],
      notes: '按月复利、每月月末投入计算，不含手续费与税费。',
    }),
  },
  {
    key: 'volume',
    match: /体积|容积|立方|长.{0,4}宽.{0,4}高|表面积|长方体/,
    plan: {
      title: '长方体体积',
      kind: 'generic',
      category: '几何计算',
      summary: '根据长、宽、高计算长方体的体积、表面积与底面积。',
      modules: ['长宽高输入', '体积计算', '表面积计算', '底面积计算'],
    },
    build: () => ({
      ...base,
      kind: 'generic',
      title: '长方体体积计算器',
      tagline: '输入长宽高，算体积和表面积',
      icon: '📦',
      category: '几何计算',
      inputs: [
        { id: 'length', label: '长', type: 'number', default: 2, min: 0, max: 1000, step: 0.1, unit: '米' },
        { id: 'width', label: '宽', type: 'number', default: 1.5, min: 0, max: 1000, step: 0.1, unit: '米' },
        { id: 'height', label: '高', type: 'number', default: 1, min: 0, max: 1000, step: 0.1, unit: '米' },
      ],
      outputs: [
        { id: 'volume', label: '体积（立方米）', expr: 'length * width * height', format: 'number', decimals: 3, emphasis: true },
        { id: 'surface', label: '表面积（平方米）', expr: '2 * (length * width + length * height + width * height)', format: 'number', decimals: 3, emphasis: false },
        { id: 'base_area', label: '底面积（平方米）', expr: 'length * width', format: 'number', decimals: 3, emphasis: false },
      ],
      insights: ['1 立方米 = 1000 升。', '长宽高单位需保持一致。'],
      notes: '按长方体公式精确计算。',
    }),
  },
  {
    key: 'bmi',
    match: /bmi|体重指数|身高.{0,6}体重|体重.{0,6}身高|胖瘦/i,
    plan: {
      title: 'BMI 计算',
      kind: 'generic',
      category: '健康计算',
      summary: '根据身高体重计算 BMI 与正常体重区间。',
      modules: ['身高体重输入', 'BMI 计算', '正常体重区间'],
    },
    build: () => ({
      ...base,
      kind: 'generic',
      title: 'BMI 计算器',
      tagline: '看看体重是否在健康范围',
      icon: '⚖️',
      category: '健康计算',
      inputs: [
        { id: 'height_cm', label: '身高', type: 'slider', default: 170, min: 100, max: 230, step: 1, unit: 'cm' },
        { id: 'weight_kg', label: '体重', type: 'slider', default: 65, min: 20, max: 200, step: 0.5, unit: 'kg' },
      ],
      outputs: [
        { id: 'bmi', label: 'BMI', expr: 'weight_kg / (height_cm / 100) ^ 2', format: 'number', decimals: 1, emphasis: true, hint: '中国标准：18.5–23.9 为正常' },
        { id: 'ideal_low', label: '正常体重下限', expr: '18.5 * (height_cm / 100) ^ 2', format: 'number', decimals: 1, emphasis: false, hint: '单位 kg' },
        { id: 'ideal_high', label: '正常体重上限', expr: '23.9 * (height_cm / 100) ^ 2', format: 'number', decimals: 1, emphasis: false, hint: '单位 kg' },
      ],
      insights: ['BMI 不区分肌肉与脂肪，仅作参考。'],
      notes: 'BMI = 体重(kg) ÷ 身高(m)²，区间采用中国成人标准。',
    }),
  },
  {
    key: 'discount',
    match: /折扣|打折|优惠|原价|折后|满减/,
    plan: {
      title: '折扣计算',
      kind: 'generic',
      category: '购物计算',
      summary: '根据原价与折扣计算折后价和节省金额。',
      modules: ['原价与折扣输入', '折后价', '节省金额'],
    },
    build: () => ({
      ...base,
      kind: 'generic',
      title: '折扣计算器',
      tagline: '一眼算清折后价和省了多少',
      icon: '🏷️',
      category: '购物计算',
      inputs: [
        { id: 'price', label: '原价', type: 'number', default: 299, min: 0, max: 1000000, step: 1, unit: '元' },
        { id: 'discount', label: '折扣', type: 'slider', default: 8, min: 0.1, max: 10, step: 0.1, unit: '折' },
        { id: 'quantity', label: '数量', type: 'number', default: 1, min: 1, max: 1000, step: 1, unit: '件' },
      ],
      outputs: [
        { id: 'final_price', label: '折后总价', expr: 'price * discount / 10 * quantity', format: 'currency', decimals: 2, emphasis: true },
        { id: 'saved', label: '节省金额', expr: 'price * quantity - price * discount / 10 * quantity', format: 'currency', decimals: 2, emphasis: true },
        { id: 'unit_price', label: '折后单价', expr: 'price * discount / 10', format: 'currency', decimals: 2, emphasis: false },
      ],
      insights: ['8 折即原价的 80%。'],
      notes: '按「折」计算：折后价 = 原价 × 折扣 ÷ 10。',
    }),
  },
];

const GENERIC: Template = {
  key: 'generic',
  match: /.*/,
  plan: {
    title: '通用计算',
    kind: 'generic',
    category: '通用计算',
    summary: '未匹配到专用模板，提供两数的基础四则运算与占比计算。',
    modules: ['数值输入', '四则运算', '占比计算'],
  },
  build: () => ({
    ...base,
    kind: 'generic',
    title: '通用计算器',
    tagline: '两数的四则运算与占比',
    icon: '🧮',
    category: '通用计算',
    inputs: [
      { id: 'a', label: '数值 A', type: 'number', default: 100, min: -1000000, max: 1000000, step: 1 },
      { id: 'b', label: '数值 B', type: 'number', default: 25, min: -1000000, max: 1000000, step: 1 },
    ],
    outputs: [
      { id: 'sum', label: 'A + B', expr: 'a + b', format: 'number', decimals: 4, emphasis: false },
      { id: 'diff', label: 'A − B', expr: 'a - b', format: 'number', decimals: 4, emphasis: false },
      { id: 'product', label: 'A × B', expr: 'a * b', format: 'number', decimals: 4, emphasis: true },
      { id: 'quotient', label: 'A ÷ B', expr: 'a / b', format: 'number', decimals: 4, emphasis: false },
      { id: 'ratio', label: 'B 占 A 的比例', expr: 'b / a * 100', format: 'percent', decimals: 2, emphasis: false },
    ],
    insights: ['模型恢复后可重新生成更贴合需求的专用工具。'],
    notes: '本地规则未识别出具体场景，提供通用计算能力。',
  }),
};

export function matchTemplate(prompt: string): Template {
  return TEMPLATES.find((template) => template.match.test(prompt)) ?? GENERIC;
}

export function offlinePlan(prompt: string): SpecPlan {
  const template = matchTemplate(prompt);
  return {
    ...template.plan,
    notes: template.key === 'generic' ? ['未匹配专用模板'] : [`命中本地模板：${template.plan.title}`],
  };
}

export function offlineSpec(prompt: string): AppSpec {
  return matchTemplate(prompt).build(prompt);
}
