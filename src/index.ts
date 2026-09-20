/**
 * tooltiki-financial
 *
 * Financial maths with no dependencies: amortisation schedules, APR, IRR and
 * XIRR, compound growth, progressive tax, inflation, and money that splits
 * without losing a cent.
 *
 * **Every rate is a decimal fraction.** 6.5% is `0.065`. `fromPercent(6.5)` is
 * there for when the number arrives from a form field.
 *
 * Runtime-agnostic: it touches no Node built-in, so the same code runs in a
 * browser, a worker or an edge function.
 *
 * Interactive versions of most of this: https://tooltiki.com
 */

export { assertFinite, assertPositive, fromPercent, periodicRate, toPercent } from './types.js';
export type { LoanTerms } from './types.js';

export {
    allocate,
    formatMoney,
    fromMinorUnits,
    roundMoney,
    splitEvenly,
    sumsTo,
    toMinorUnits,
} from './money.js';
export type { FormatMoneyOptions } from './money.js';

export {
    amortise,
    interestOnlyPayment,
    linearSchedule,
    payment,
    payoffPeriods,
    principalFromPayment,
    remainingBalance,
    totalInterest,
} from './loan.js';
export type { AmortisationOptions, AmortisationResult, AmortisationRow } from './loan.js';

export {
    apr,
    continuousEffectiveRate,
    effectiveAnnualRate,
    nominalAnnualRate,
    rateFromPayment,
    solveByBisection,
} from './rate.js';
export type { AprInput, RateFromPaymentInput } from './rate.js';

export {
    cagr,
    compound,
    futureValue,
    presentValue,
    realRate,
    ruleOf72,
    yearsToDouble,
} from './growth.js';
export type { CompoundInput, CompoundResult, CompoundYear, FutureValueInput } from './growth.js';

export { drawdown, requiredContribution, sustainableWithdrawal, timeToTarget } from './goal.js';
export type {
    DrawdownInput,
    DrawdownResult,
    RequiredContributionInput,
    SustainableWithdrawalInput,
    TimeToTarget,
    TimeToTargetInput,
} from './goal.js';

export { annuityPayment, irr, npv, paybackPeriod, xirr, xnpv } from './cashflow.js';
export type { DatedCashflow, IrrOptions, PaybackResult } from './cashflow.js';

export { cappedRate, grossUp, progressiveTax, validateBrackets } from './tax.js';
export type { TaxBand, TaxBracket, TaxResult } from './tax.js';

export {
    adjustByIndex,
    futurePrice,
    inflationRate,
    purchasingPower,
    yearsToHalveValue,
} from './inflation.js';
export type { InflationResult } from './inflation.js';
