/**
 * Converting between the rates a product quotes and the rate you actually pay.
 *
 * A savings account paying "5% AER" and a loan charging "5% APR" are not
 * describing the same arithmetic, and a credit card quoting a monthly rate is
 * describing a third. Everything here exists because the number on the
 * marketing page is rarely the number in the formula.
 */
import { assertFinite, assertPositive, type LoanTerms } from './types.js';
import { payment } from './loan.js';

/**
 * What a nominal rate actually earns once compounding is counted.
 * The AER or APY: 12% compounded monthly is 12.68% a year.
 */
export function effectiveAnnualRate(nominalAnnualRate: number, compoundsPerYear: number): number {
    assertFinite(nominalAnnualRate, 'nominalAnnualRate');
    assertPositive(compoundsPerYear, 'compoundsPerYear');
    return (1 + nominalAnnualRate / compoundsPerYear) ** compoundsPerYear - 1;
}

/** The reverse: the nominal rate that produces a given effective rate. */
export function nominalAnnualRate(effectiveRate: number, compoundsPerYear: number): number {
    assertFinite(effectiveRate, 'effectiveRate');
    assertPositive(compoundsPerYear, 'compoundsPerYear');
    if (effectiveRate <= -1) throw new RangeError('effectiveRate must be greater than -1');
    return compoundsPerYear * ((1 + effectiveRate) ** (1 / compoundsPerYear) - 1);
}

/** Continuously compounded, the limit as the compounding frequency rises. */
export function continuousEffectiveRate(nominalAnnualRate: number): number {
    assertFinite(nominalAnnualRate, 'nominalAnnualRate');
    return Math.exp(nominalAnnualRate) - 1;
}

/**
 * Solve a function that decreases as its argument rises, by bisection.
 *
 * Bisection rather than Newton on purpose: it cannot diverge, it cannot land
 * on a zero derivative, and for a problem this small the extra iterations cost
 * nothing. A solver that occasionally returns nonsense is worse than a slow one.
 */
function bisect(f: (x: number) => number, low: number, high: number, tolerance = 1e-12, maxIterations = 200): number | null {
    let fLow = f(low);
    let fHigh = f(high);
    if (!Number.isFinite(fLow) || !Number.isFinite(fHigh)) return null;
    if (fLow === 0) return low;
    if (fHigh === 0) return high;
    if (fLow > 0 === fHigh > 0) return null; // no sign change: no root in here

    let a = low;
    let b = high;
    for (let i = 0; i < maxIterations; i++) {
        const mid = (a + b) / 2;
        const fMid = f(mid);
        if (!Number.isFinite(fMid)) return null;
        if (fMid === 0 || (b - a) / 2 < tolerance) return mid;
        if (fMid > 0 === fLow > 0) {
            a = mid;
            fLow = fMid;
        } else {
            b = mid;
            fHigh = fMid;
        }
    }
    return (a + b) / 2;
}

export interface RateFromPaymentInput {
    principal: number;
    /** The instalment actually charged. */
    payment: number;
    periods: number;
    paymentsPerYear?: number;
}

/**
 * The nominal annual rate implied by a payment.
 *
 * The question behind "the dealer says 350 a month over four years on 15,000 —
 * what rate is that?". There is no closed form, so it is solved numerically.
 * Returns null when no rate can produce that payment, which is the honest
 * answer to a payment lower than principal ÷ periods.
 */
export function rateFromPayment(input: RateFromPaymentInput): number | null {
    assertPositive(input.principal, 'principal');
    assertPositive(input.payment, 'payment');
    if (!Number.isFinite(input.periods) || input.periods < 1) throw new RangeError('periods must be at least 1');
    const perYear = input.paymentsPerYear ?? 12;
    assertPositive(perYear, 'paymentsPerYear');

    // Below this the payments never even cover the principal.
    if (input.payment * input.periods <= input.principal) return null;

    const target = (annualRate: number) =>
        payment({ principal: input.principal, annualRate, periods: input.periods, paymentsPerYear: perYear }) - input.payment;

    // Payment rises with rate, so the sign convention is the reverse of the
    // solver's; negate to keep bisect's contract.
    return bisect((rate) => -target(rate), 0, 100);
}

export interface AprInput extends LoanTerms {
    /**
     * Fees financed into the loan or paid at closing — arrangement fees,
     * points, broker fees. These are what separate the APR from the interest
     * rate, and leaving them out is how a comparison ends up meaningless.
     */
    fees?: number;
}

/**
 * The annual percentage rate: the rate at which the money you actually receive
 * equals the payments you actually make.
 *
 * The interest rate is charged on the full principal; the APR is measured
 * against the principal *minus* the fees, because that is what reached you. On
 * a loan with no fees the two are the same number, which is the useful way to
 * remember what the APR is for.
 */
export function apr(input: AprInput): number | null {
    const fees = input.fees ?? 0;
    if (fees < 0) throw new RangeError('fees must not be negative');
    const perYear = input.paymentsPerYear ?? 12;
    const instalment = payment(input);
    const netAdvance = input.principal - fees;
    if (netAdvance <= 0) return null;
    return rateFromPayment({
        principal: netAdvance,
        payment: instalment,
        periods: input.periods,
        paymentsPerYear: perYear,
    });
}

export { bisect as solveByBisection };
