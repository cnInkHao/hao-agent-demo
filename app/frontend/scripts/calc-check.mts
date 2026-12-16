/**
 * Deterministic guardrail checks for the calculation engine.
 * Run: node --experimental-strip-types scripts/calc-check.mts
 */
import { buildLoanModel, CalcError, evaluateExpression } from '../src/lib/spec.ts';

let failures = 0;
const check = (name: string, ok: boolean, detail: unknown) => {
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ->  ${String(detail)}`);
};
const throwsCalcError = (fn: () => unknown) => {
  try {
    fn();
    return 'no error';
  } catch (error) {
    return error instanceof CalcError ? `CalcError: ${(error as Error).message}` : `other: ${(error as Error).message}`;
  }
};

check('长×宽×高（小数）', evaluateExpression('length * width * height', { length: 1.1, width: 2.2, height: 3.3 }) === 7.986, evaluateExpression('length * width * height', { length: 1.1, width: 2.2, height: 3.3 }));
check('长×宽×高（极大值 1e15）', evaluateExpression('length * width * height', { length: 1e15, width: 1e15, height: 1e15 }) === 1e45, evaluateExpression('length * width * height', { length: 1e15, width: 1e15, height: 1e15 }));
check('长×宽×高（极小值）', evaluateExpression('a * b * c', { a: 1e-7, b: 1e-7, c: 1e-7 }) === 1e-21, evaluateExpression('a * b * c', { a: 1e-7, b: 1e-7, c: 1e-7 }));
check('0.1 + 0.2 无浮点误差', evaluateExpression('a + b', { a: 0.1, b: 0.2 }) === 0.3, evaluateExpression('a + b', { a: 0.1, b: 0.2 }));
check('负数参与运算', evaluateExpression('a * b', { a: -3, b: 4 }) === -12, evaluateExpression('a * b', { a: -3, b: 4 }));

const divZero = throwsCalcError(() => evaluateExpression('a / b', { a: 1, b: 0 }));
check('除以 0 明确报错（不返回 0）', divZero.startsWith('CalcError'), divZero);
const overflow = throwsCalcError(() => evaluateExpression('x ^ 1000', { x: 1e10 }));
check('超出显示范围明确报错', overflow.startsWith('CalcError'), overflow);
const negSqrt = throwsCalcError(() => evaluateExpression('sqrt(x)', { x: -4 }));
check('负数开方明确报错', negSqrt.startsWith('CalcError'), negSqrt);
const unknownVar = throwsCalcError(() => evaluateExpression('a * missing', { a: 1 }));
check('未知变量明确报错', unknownVar.startsWith('CalcError'), unknownVar);

const pmt = evaluateExpression('pmt(p, r, n)', { p: 1_000_000, r: 3.85, n: 360 });
check('pmt：100 万 / 3.85% / 30 年 ≈ 4688.08', Math.abs(pmt - 4688.08) < 0.01, pmt.toFixed(4));
const loan = buildLoanModel({ principal: 1_000_000, annualRatePct: 3.85, years: 30, method: 'equal_payment', prepayAmount: 0, prepayYear: 5 });
check('贷款引擎与 pmt 一致', Math.abs(loan.monthlyPayment - pmt) < 0.01, loan.monthlyPayment.toFixed(4));
check('复利 fv：1 万 / 5% / 10 年 = 16288.95', Math.abs(evaluateExpression('fv(p, r, y, 1)', { p: 10000, r: 5, y: 10 }) - 16288.946267774) < 1e-6, evaluateExpression('fv(p, r, y, 1)', { p: 10000, r: 5, y: 10 }));
check('零利率月供 = 本金 / 期数', evaluateExpression('pmt(p, r, n)', { p: 120000, r: 0, n: 120 }) === 1000, evaluateExpression('pmt(p, r, n)', { p: 120000, r: 0, n: 120 }));

const absurd = buildLoanModel({ principal: -5, annualRatePct: 99999, years: 0, method: 'equal_payment', prepayAmount: -1, prepayYear: -3 });
check('离谱贷款参数不产生 NaN', [absurd.monthlyPayment, absurd.totalInterest, absurd.totalPayment].every(Number.isFinite), JSON.stringify({ m: absurd.monthlyPayment, i: absurd.totalInterest }));
const huge = buildLoanModel({ principal: 1e12, annualRatePct: 4.2, years: 30, method: 'equal_principal', prepayAmount: 5e11, prepayYear: 3 });
check('超大本金 + 等额本金 + 提前还款', Number.isFinite(huge.monthlyPayment) && (huge.prepayment?.interestSaved ?? 0) > 0, huge.monthlyPayment.toFixed(2));
const nanInput = buildLoanModel({ principal: Number.NaN, annualRatePct: Number.POSITIVE_INFINITY, years: 30, method: 'equal_payment', prepayAmount: 0, prepayYear: 1 });
check('NaN / Infinity 输入被安全处理', Number.isFinite(nanInput.monthlyPayment), nanInput.monthlyPayment);

console.log(failures ? `\n${failures} 项未通过` : '\n全部通过');
process.exit(failures ? 1 : 0);
