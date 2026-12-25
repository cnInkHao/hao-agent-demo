import Decimal from 'decimal.js';

/**
 * The spec contract produced by the generator and consumed by the runtime.
 * Everything here is data-driven: no app-specific branching beyond the optional
 * loan module, which is a documented part of the contract.
 */

export type SpecKind = 'loan' | 'savings' | 'generic' | 'react';
export type Trial = {action:'click'|'key'|'input'|'swipe'; selector?:string; value?:string};
export type Program = {source:string; steps:Trial[]; theme:Record<string,string>};
export type InputType = 'number' | 'slider';
export type OutputFormat = 'currency' | 'number' | 'percent' | 'months';
export type RepaymentMethod = 'equal_payment' | 'equal_principal';

export interface SpecInput {
  id: string;
  label: string;
  type: InputType;
  default: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  help?: string;
}

export interface SpecOutput {
  id: string;
  label: string;
  expr: string;
  format: OutputFormat;
  decimals: number;
  emphasis: boolean;
  hint?: string;
}

export interface SpecChart {
  mode: 'balance' | 'sweep';
  title: string;
  xLabel: string;
  yLabel: string;
  xInput?: string | null;
  series: { label: string; expr: string }[];
}

export interface SpecLoan {
  principalInput: string;
  rateInput: string;
  yearsInput: string;
  prepayAmountInput: string;
  prepayYearInput: string;
  method: RepaymentMethod;
  allowMethodToggle: boolean;
  compareEarlyRepayment: boolean;
}

export interface AppSpec {
  program?: Program;
  version: number;
  kind: SpecKind;
  title: string;
  tagline: string;
  icon: string;
  category: string;
  currency: string;
  inputs: SpecInput[];
  outputs: SpecOutput[];
  chart: SpecChart | null;
  loan: SpecLoan | null;
  insights: string[];
  notes: string;
  model?: string;
}

export interface SpecPlan {
  title: string;
  kind: SpecKind;
  category: string;
  summary: string;
  modules: string[];
  notes: string[];
}

/* ------------------------------------------------------------------ *
 * Expression evaluation
 * A tiny recursive-descent parser so generated formulas never touch
 * `eval`. Grammar matches the backend validator exactly.
 * ------------------------------------------------------------------ */

type Token = { kind: 'number' | 'ident' | 'op'; value: string };

const OPERATORS = '+-*/%^(),';

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (/[0-9.]/.test(char)) {
      const match = /^\d*\.?\d+/.exec(source.slice(index));
      if (!match) throw new Error(`数字格式错误: ${source.slice(index, index + 8)}`);
      tokens.push({ kind: 'number', value: match[0] });
      index += match[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      const match = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(index));
      if (!match) throw new Error('标识符格式错误');
      tokens.push({ kind: 'ident', value: match[0] });
      index += match[0].length;
      continue;
    }
    if (OPERATORS.includes(char)) {
      tokens.push({ kind: 'op', value: char });
      index += 1;
      continue;
    }
    throw new Error(`不支持的字符 ${char}`);
  }
  if (!tokens.length) throw new Error('表达式为空');
  return tokens;
}

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP, toExpPos: 40, toExpNeg: -20 });

/** Raised for any value the calculator cannot honestly produce; shown to the user verbatim. */
export class CalcError extends Error {}

const D = (value: number | string | Decimal) => new Decimal(value);

function checked(value: Decimal, op: string): Decimal {
  if (value.isNaN()) throw new CalcError(`${op} 的结果无定义`);
  if (!value.isFinite()) throw new CalcError(`${op} 的结果超出可计算范围`);
  return value;
}

const FUNCTIONS: Record<string, (...args: Decimal[]) => Decimal> = {
  min: (...args) => Decimal.min(...args),
  max: (...args) => Decimal.max(...args),
  abs: (value) => value.abs(),
  round: (value, digits = D(0)) => value.toDecimalPlaces(digits.toNumber()),
  floor: (value) => value.floor(),
  ceil: (value) => value.ceil(),
  sqrt: (value) => {
    if (value.isNegative()) throw new CalcError('不能对负数开平方');
    return value.sqrt();
  },
  pow: (base, exponent) => base.pow(exponent),
  clamp: (value, low, high) => Decimal.min(Decimal.max(value, low), high),
  /** Percentage of a value: pct(200, 15) = 30. */
  pct: (value, percent) => value.times(percent).div(100),
  /** Equal-instalment payment per month for an annual rate in percent. */
  pmt: (principal, annualRatePct, months) => {
    if (!months || months.lte(0)) throw new CalcError('还款期数必须大于 0');
    const rate = annualRatePct.div(1200);
    if (rate.isZero()) return principal.div(months);
    const growth = rate.plus(1).pow(months);
    return checked(principal.times(rate).times(growth).div(growth.minus(1)), '月供');
  },
  /** Compound growth of a lump sum: fv(principal, annualRatePct, years, periodsPerYear). */
  fv: (principal, annualRatePct, years, periodsPerYear = D(1)) => {
    if (periodsPerYear.lte(0)) throw new CalcError('每年计息次数必须大于 0');
    const rate = annualRatePct.div(100).div(periodsPerYear);
    return checked(principal.times(rate.plus(1).pow(years.times(periodsPerYear))), '复利');
  },
  /** Future value of equal monthly contributions: fv_series(payment, annualRatePct, months). */
  fv_series: (payment, annualRatePct, months) => {
    const rate = annualRatePct.div(1200);
    if (rate.isZero()) return payment.times(months);
    return checked(payment.times(rate.plus(1).pow(months).minus(1)).div(rate), '定投终值');
  },
};

export const FORMULA_FUNCTIONS = Object.keys(FUNCTIONS);

const OPERATOR_TEXT: Record<string, string> = { '*': ' × ', '/': ' ÷ ', '+': ' + ', '-': ' − ', '%': ' mod ', '^': '^', ',': ', ' };

/** Human-readable formula with variable ids replaced by their labels. */
export function describeFormula(source: string, labels: Record<string, string>): string {
  try {
    return tokenize(source)
      .map((token) => {
        if (token.kind === 'ident') return labels[token.value] ?? token.value;
        if (token.kind === 'op') return OPERATOR_TEXT[token.value] ?? token.value;
        return token.value;
      })
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
  } catch {
    return source;
  }
}

/**
 * Deterministic, arbitrary-precision evaluation. The model only supplies the
 * formula text; every number is produced here, never by the model.
 */
export function evaluateExpression(source: string, scope: Record<string, number>): number {
  const result = evaluateDecimal(source, scope);
  const asNumber = result.toNumber();
  if (!Number.isFinite(asNumber)) throw new CalcError('结果超出可显示范围');
  return asNumber;
}

function evaluateDecimal(source: string, scope: Record<string, number>): Decimal {
  const tokens = tokenize(source);
  let position = 0;

  const peek = () => tokens[position];
  const take = () => {
    const token = tokens[position];
    if (!token) throw new Error('表达式意外结束');
    position += 1;
    return token;
  };

  const parseExpression = (): Decimal => {
    let value = parseTerm();
    while (peek() && peek().kind === 'op' && '+-'.includes(peek().value)) {
      const op = take().value;
      const right = parseTerm();
      value = checked(op === '+' ? value.plus(right) : value.minus(right), op === '+' ? '加法' : '减法');
    }
    return value;
  };

  const parseTerm = (): Decimal => {
    let value = parseFactor();
    while (peek() && peek().kind === 'op' && '*/%'.includes(peek().value)) {
      const op = take().value;
      const right = parseFactor();
      if (op === '*') {
        value = checked(value.times(right), '乘法');
      } else {
        if (right.isZero()) throw new CalcError('除数为 0，无法计算');
        value = checked(op === '/' ? value.div(right) : value.mod(right), op === '/' ? '除法' : '取余');
      }
    }
    return value;
  };

  const parseFactor = (): Decimal => {
    const token = peek();
    if (token && token.kind === 'op' && '+-'.includes(token.value)) {
      take();
      const value = parseFactor();
      return token.value === '-' ? value.negated() : value;
    }
    const base = parsePrimary();
    if (peek() && peek().kind === 'op' && peek().value === '^') {
      take();
      const exponent = parseFactor();
      if (base.isZero() && exponent.isNegative()) throw new CalcError('0 不能取负数次幂');
      if (base.isNegative() && !exponent.isInteger()) throw new CalcError('负数不能取小数次幂');
      return checked(base.pow(exponent), '乘方');
    }
    return base;
  };

  const parsePrimary = (): Decimal => {
    const token = take();
    if (token.kind === 'number') return D(token.value);
    if (token.kind === 'op' && token.value === '(') {
      const value = parseExpression();
      if (take().value !== ')') throw new Error('括号不匹配');
      return value;
    }
    if (token.kind === 'ident') {
      if (peek() && peek().kind === 'op' && peek().value === '(') {
        take();
        const args = [parseExpression()];
        while (peek() && peek().kind === 'op' && peek().value === ',') {
          take();
          args.push(parseExpression());
        }
        if (take().value !== ')') throw new Error('函数括号不匹配');
        const fn = FUNCTIONS[token.value];
        if (!fn) throw new Error(`不支持的函数 ${token.value}`);
        return fn(...args);
      }
      const value = scope[token.value];
      if (typeof value !== 'number') throw new CalcError(`未知变量 ${token.value}`);
      if (!Number.isFinite(value)) throw new CalcError(`${token.value} 不是有效数字`);
      return D(value);
    }
    throw new Error(`意外的符号 ${token.value}`);
  };

  const result = parseExpression();
  if (position < tokens.length) throw new Error(`多余的内容 ${tokens[position].value}`);
  return result;
}

/* ------------------------------------------------------------------ *
 * Loan engine
 * ------------------------------------------------------------------ */

export interface SchedulePoint {
  month: number;
  payment: number;
  interest: number;
  principal: number;
  balance: number;
}

export interface LoanModel {
  method: RepaymentMethod;
  monthlyPayment: number;
  months: number;
  totalPayment: number;
  totalInterest: number;
  schedule: SchedulePoint[];
  balanceSeries: { year: number; baseline: number; prepaid: number }[];
  prepayment: {
    amount: number;
    month: number;
    balanceThen: number;
    monthlyPaymentAfter: number;
    interestSaved: number;
    monthsSaved: number;
    totalInterestAfter: number;
    totalPaymentAfter: number;
    monthsAfter: number;
  } | null;
}

interface LoanParams {
  principal: number;
  annualRatePct: number;
  years: number;
  method: RepaymentMethod;
  prepayAmount: number;
  prepayYear: number;
}

const MAX_LOAN_MONTHS = 1200;

/** Normalise loan inputs so absurd values still produce a defined result. */
function sanitizeLoan(params: LoanParams): LoanParams {
  const finite = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback);
  return {
    ...params,
    principal: Math.max(finite(params.principal, 0), 0),
    annualRatePct: Math.min(Math.max(finite(params.annualRatePct, 0), 0), 1000),
    years: Math.min(Math.max(finite(params.years, 1), 1 / 12), MAX_LOAN_MONTHS / 12),
    prepayAmount: Math.max(finite(params.prepayAmount, 0), 0),
    prepayYear: Math.max(finite(params.prepayYear, 0), 0),
  };
}

function simulate(rawParams: LoanParams, prepay: { amount: number; month: number } | null) {
  const params = sanitizeLoan(rawParams);
  const { principal, annualRatePct, years, method } = params;
  const monthlyRate = annualRatePct / 100 / 12;
  const term = Math.max(Math.round(years * 12), 1);
  const basePrincipalPart = principal / term;
  const annuityPayment =
    monthlyRate === 0
      ? principal / term
      : (principal * monthlyRate * (1 + monthlyRate) ** term) / ((1 + monthlyRate) ** term - 1);

  let balance = principal;
  let totalInterest = 0;
  let totalPayment = 0;
  let payment = method === 'equal_payment' ? annuityPayment : basePrincipalPart + balance * monthlyRate;
  const schedule: SchedulePoint[] = [];
  let months = 0;
  let prepaymentApplied = false;
  let balanceThen = 0;
  let paymentAfter = payment;
  let extraPaid = 0;

  while (balance > 0.01 && months < term + 24) {
    months += 1;
    const interest = balance * monthlyRate;
    let principalPart: number;

    if (method === 'equal_payment') {
      principalPart = Math.min(payment - interest, balance);
    } else {
      const remainingTerm = Math.max(term - months + 1, 1);
      principalPart = Math.min(balance / remainingTerm, balance);
    }

    balance = Math.max(balance - principalPart, 0);
    totalInterest += interest;
    totalPayment += principalPart + interest;

    if (prepay && !prepaymentApplied && months === prepay.month) {
      const applied = Math.min(prepay.amount, balance);
      balance = Math.max(balance - applied, 0);
      extraPaid = applied;
      totalPayment += applied;
      prepaymentApplied = true;
      balanceThen = balance;
      if (method === 'equal_principal' && balance > 0) {
        const remainingTerm = Math.max(term - months, 1);
        payment = balance / remainingTerm + balance * monthlyRate;
      }
      paymentAfter = payment;
    }

    schedule.push({
      month: months,
      payment: principalPart + interest,
      interest,
      principal: principalPart,
      balance,
    });
  }

  return {
    schedule,
    months,
    totalInterest,
    totalPayment,
    basePayment: annuityPayment,
    balanceThen,
    paymentAfter,
    extraPaid,
  };
}

export function buildLoanModel(rawParams: LoanParams): LoanModel {
  const params = sanitizeLoan(rawParams);
  const baseline = simulate({ ...params }, null);
  const prepayMonth = Math.min(Math.max(Math.round(params.prepayYear * 12), 1), baseline.months);
  const shouldPrepay = params.prepayAmount > 0 && prepayMonth < baseline.months - 1;
  const prepaid = shouldPrepay
    ? simulate({ ...params }, { amount: params.prepayAmount, month: prepayMonth })
    : null;

  const maxYears = Math.ceil(baseline.months / 12);
  const balanceSeries: LoanModel['balanceSeries'] = [];
  for (let year = 0; year <= maxYears; year += 1) {
    const monthIndex = Math.min(year * 12, baseline.months) - 1;
    const baselinePoint = monthIndex < 0 ? null : baseline.schedule[monthIndex];
    const prepaidPoint = prepaid && monthIndex < prepaid.schedule.length ? prepaid.schedule[monthIndex] : null;
    balanceSeries.push({
      year,
      baseline: baselinePoint ? Math.round(baselinePoint.balance) : 0,
      prepaid: prepaid
        ? monthIndex < 0
          ? params.principal
          : Math.round(prepaidPoint ? prepaidPoint.balance : 0)
        : Math.round(baselinePoint ? baselinePoint.balance : 0),
    });
  }

  return {
    method: params.method,
    monthlyPayment: baseline.schedule[0]?.payment ?? baseline.basePayment,
    months: baseline.months,
    totalPayment: baseline.totalPayment,
    totalInterest: baseline.totalInterest,
    schedule: baseline.schedule,
    balanceSeries,
    prepayment: prepaid
      ? {
          amount: prepaid.extraPaid,
          month: prepayMonth,
          balanceThen: prepaid.balanceThen,
          monthlyPaymentAfter: prepaid.paymentAfter,
          interestSaved: Math.max(baseline.totalInterest - prepaid.totalInterest, 0),
          monthsSaved: Math.max(baseline.months - prepaid.months, 0),
          totalInterestAfter: prepaid.totalInterest,
          totalPaymentAfter: prepaid.totalPayment,
          monthsAfter: prepaid.months,
        }
      : null,
  };
}

/* ------------------------------------------------------------------ *
 * Resolution: spec + current input values -> rendered result
 * ------------------------------------------------------------------ */

export function defaultValues(spec: AppSpec): Record<string, number> {
  return spec.inputs.reduce<Record<string, number>>((acc, input) => {
    acc[input.id] = input.default;
    return acc;
  }, {});
}

export function formatValue(value: number, format: OutputFormat, decimals: number, currency = '¥') {
  if (!Number.isFinite(value)) return '—';
  const fixed = value.toFixed(decimals);
  switch (format) {
    case 'currency':
      return `${currency}${Number(fixed).toLocaleString('zh-CN', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}`;
    case 'percent':
      return `${Number(fixed).toFixed(decimals)}%`;
    case 'months': {
      const total = Math.round(value);
      if (total < 12) return `${total} 个月`;
      const years = Math.floor(total / 12);
      const rest = total % 12;
      return rest ? `${years} 年 ${rest} 个月` : `${years} 年`;
    }
    default:
      return Number(fixed).toLocaleString('zh-CN', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
  }
}

export interface ResolvedOutput {
  id: string;
  label: string;
  value: number;
  formatted: string;
  emphasis: boolean;
  hint?: string;
  formula: string;
}

const SYSTEM_LABELS: Record<string, string> = {
  payment: '月供',
  monthly_payment: '月供',
  total_interest: '利息总额',
  total_payment: '还款总额',
  months: '还款期数',
  interest_saved: '节省利息',
  payment_after_prepay: '提前还款后月供',
  months_saved: '缩短月数',
  balance_at_prepay: '提前还款时剩余本金',
};

export interface ResolvedChartSeries {
  label: string;
  color: string;
}

export interface ResolvedApp {
  outputs: ResolvedOutput[];
  loan: LoanModel | null;
  chart: {
    title: string;
    xLabel: string;
    yLabel: string;
    series: ResolvedChartSeries[];
    data: Record<string, number | string>[];
    variant: 'line' | 'bar';
  } | null;
  errors: string[];
}

const SERIES_COLORS = ['hsl(254 100% 59%)', 'hsl(5 100% 63%)'];

function sweepData(spec: AppSpec, values: Record<string, number>, chart: SpecChart) {
  const input = spec.inputs.find((item) => item.id === chart.xInput);
  if (!input) return [];
  const steps = 12;
  const span = input.max - input.min;
  const rows: Record<string, number | string>[] = [];
  for (let index = 0; index <= steps; index += 1) {
    const x = input.min + (span * index) / steps;
    const scope = { ...values, [input.id]: x };
    const row: Record<string, number | string> = {
      x: Number(x.toFixed(2)),
      xLabel: `${formatValue(x, 'number', span > 1000 ? 0 : 1)}${input.unit ?? ''}`,
    };
    chart.series.forEach((series) => {
      try {
        row[series.label] = Number(evaluateExpression(series.expr, scope).toFixed(2));
      } catch {
        // Leave the point empty: an undefined value must never be drawn as 0.
      }
    });
    rows.push(row);
  }
  return rows;
}

export function resolveApp(
  spec: AppSpec,
  values: Record<string, number>,
  method: RepaymentMethod,
): ResolvedApp {
  const errors: string[] = [];
  let loan: LoanModel | null = null;
  const scope: Record<string, number> = { ...values };

  if (spec.kind === 'loan' && spec.loan) {
    const principal = values[spec.loan.principalInput] ?? 0;
    const annualRatePct = values[spec.loan.rateInput] ?? 0;
    const years = values[spec.loan.yearsInput] ?? 0;
    const prepayAmount = values[spec.loan.prepayAmountInput] ?? 0;
    const prepayYear = values[spec.loan.prepayYearInput] ?? 0;
    loan = buildLoanModel({ principal, annualRatePct, years, method, prepayAmount, prepayYear });
    Object.assign(scope, {
      payment: loan.monthlyPayment,
      monthly_payment: loan.monthlyPayment,
      total_interest: loan.totalInterest,
      total_payment: loan.totalPayment,
      months: loan.months,
      interest_saved: loan.prepayment?.interestSaved ?? 0,
      payment_after_prepay: loan.prepayment?.monthlyPaymentAfter ?? loan.monthlyPayment,
      months_saved: loan.prepayment?.monthsSaved ?? 0,
      balance_at_prepay: loan.prepayment?.balanceThen ?? 0,
    });
  }

  const labels: Record<string, string> = { ...SYSTEM_LABELS };
  spec.inputs.forEach((input) => {
    labels[input.id] = input.label;
  });

  const outputs: ResolvedOutput[] = spec.outputs.map((output) => {
    try {
      const value = evaluateExpression(output.expr, scope);
      return {
        id: output.id,
        label: output.label,
        value,
        formatted: formatValue(value, output.format, output.decimals, spec.currency),
        emphasis: output.emphasis,
        hint: output.hint,
        formula: describeFormula(output.expr, labels),
      };
    } catch (error) {
      const message = (error as Error).message;
      errors.push(`${output.label}: ${message}`);
      return {
        id: output.id,
        label: output.label,
        value: Number.NaN,
        formatted: '无法计算',
        emphasis: output.emphasis,
        hint: message,
        formula: describeFormula(output.expr, labels),
      };
    }
  });

  let chart: ResolvedApp['chart'] = null;
  if (spec.chart && spec.chart.series.length) {
    if (spec.chart.mode === 'balance' && loan) {
      chart = {
        title: spec.chart.title,
        xLabel: spec.chart.xLabel || '年',
        yLabel: spec.chart.yLabel || '剩余本金',
        series: [
          { label: '不提前还款', color: SERIES_COLORS[0] },
          { label: '提前还款', color: SERIES_COLORS[1] },
        ],
        data: loan.balanceSeries.map((point) => ({
          x: point.year,
          xLabel: `第 ${point.year} 年`,
          不提前还款: point.baseline,
          提前还款: point.prepaid,
        })),
        variant: 'line',
      };
    } else {
      chart = {
        title: spec.chart.title,
        xLabel: spec.chart.xLabel,
        yLabel: spec.chart.yLabel,
        series: spec.chart.series.map((series, index) => ({
          label: series.label,
          color: SERIES_COLORS[index % SERIES_COLORS.length],
        })),
        data: sweepData(spec, values, spec.chart),
        variant: 'bar',
      };
    }
  }

  return { outputs, loan, chart, errors };
}

export function isAppSpec(value: unknown): value is AppSpec {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AppSpec>;
  return (
    typeof candidate.title === 'string' &&
    Array.isArray(candidate.inputs) &&
    Array.isArray(candidate.outputs) &&
    candidate.inputs.length > 0
  );
}
