/**
 * Cash flows: what a stream of money is worth, and what return it represents.
 *
 * `irr` and `xirr` are the ones worth care. Both solve for a root, and both
 * can legitimately have none or several — an unconventional cash flow that
 * changes sign more than once has multiple internal rates of return, and no
 * library can pick the "right" one for you. These return `null` rather than
 * inventing an answer, which is the difference between a tool you can trust
 * and one that is confidently wrong twice a year.
 */
import { assertFinite } from './types.js';
import { solveByBisection } from './rate.js';

/** Net present value. `cashflows[0]` is at time zero and is not discounted. */
export function npv(rate: number, cashflows: readonly number[]): number {
    assertFinite(rate, 'rate');
    if (rate <= -1) throw new RangeError('rate must be greater than -1');
    if (cashflows.length === 0) throw new RangeError('npv needs at least one cash flow');
    let total = 0;
    for (let t = 0; t < cashflows.length; t++) {
        const amount = cashflows[t] as number;
        assertFinite(amount, `cashflows[${t}]`);
        total += amount / (1 + rate) ** t;
    }
    return total;
}

export interface IrrOptions {
    /** Lowest rate to consider. Default -0.999999. */
    min?: number;
    /** Highest rate to consider. Default 100 (10,000%). */
    max?: number;
}

/**
 * Internal rate of return: the discount rate at which the NPV is zero.
 *
 * Returns null when the cash flow never changes sign — all outgoings or all
 * income has no rate of return — and when no root exists in the search range.
 */
export function irr(cashflows: readonly number[], options: IrrOptions = {}): number | null {
    const { min = -0.999999, max = 100 } = options;
    if (cashflows.length < 2) return null;
    const hasPositive = cashflows.some((amount) => amount > 0);
    const hasNegative = cashflows.some((amount) => amount < 0);
    // No sign change means no rate makes the present value zero.
    if (!hasPositive || !hasNegative) return null;
    return solveByBisection((rate) => npv(rate, cashflows), min, max);
}

export interface DatedCashflow {
    amount: number;
    date: Date | string | number;
}

const DAYS_PER_YEAR = 365;
const MS_PER_DAY = 86_400_000;

function toTime(date: Date | string | number): number {
    const value = date instanceof Date ? date.getTime() : new Date(date).getTime();
    if (!Number.isFinite(value)) throw new RangeError(`Unreadable date: ${String(date)}`);
    return value;
}

function normalise(entries: readonly DatedCashflow[]): Array<{ amount: number; years: number }> {
    if (entries.length === 0) throw new RangeError('needs at least one cash flow');
    const times = entries.map((entry) => ({ amount: entry.amount, time: toTime(entry.date) }));
    for (const entry of times) assertFinite(entry.amount, 'amount');
    const start = Math.min(...times.map((entry) => entry.time));
    return times.map((entry) => ({ amount: entry.amount, years: (entry.time - start) / MS_PER_DAY / DAYS_PER_YEAR }));
}

/**
 * Net present value of cash flows on actual dates, discounted on a 365-day
 * year. The equivalent of Excel's XNPV, and the one to use whenever the
 * intervals are not equal — which, for anything real, they are not.
 */
export function xnpv(rate: number, entries: readonly DatedCashflow[]): number {
    assertFinite(rate, 'rate');
    if (rate <= -1) throw new RangeError('rate must be greater than -1');
    return normalise(entries).reduce((total, entry) => total + entry.amount / (1 + rate) ** entry.years, 0);
}

/** Internal rate of return on actual dates. Excel's XIRR. */
export function xirr(entries: readonly DatedCashflow[], options: IrrOptions = {}): number | null {
    const { min = -0.999999, max = 100 } = options;
    if (entries.length < 2) return null;
    const hasPositive = entries.some((entry) => entry.amount > 0);
    const hasNegative = entries.some((entry) => entry.amount < 0);
    if (!hasPositive || !hasNegative) return null;
    return solveByBisection((rate) => xnpv(rate, entries), min, max);
}

export interface PaybackResult {
    /** Periods until the cumulative flow first turns positive, interpolated. */
    periods: number;
    /** True when it never does within the flows given. */
    neverRecovered: boolean;
}

/**
 * When the money comes back. Interpolates within the period it happens in,
 * because "somewhere in year four" is not an answer anyone can act on.
 *
 * Undiscounted on purpose: for the discounted version, run the flows through
 * `npv` first, or use `irr` to compare against a hurdle rate.
 */
export function paybackPeriod(cashflows: readonly number[]): PaybackResult {
    let cumulative = 0;
    for (let t = 0; t < cashflows.length; t++) {
        const amount = cashflows[t] as number;
        const before = cumulative;
        cumulative += amount;
        if (before < 0 && cumulative >= 0) {
            // Split the period at the point the balance crosses zero.
            const fraction = amount === 0 ? 0 : -before / amount;
            return { periods: t - 1 + fraction, neverRecovered: false };
        }
    }
    return { periods: Number.POSITIVE_INFINITY, neverRecovered: true };
}

/**
 * The payment a present sum supports, or the sum a payment builds — an
 * ordinary annuity, with `due` for payments at the start of each period.
 */
export function annuityPayment(input: { presentValue: number; rate: number; periods: number; due?: boolean }): number {
    const { presentValue: pv, rate, periods, due = false } = input;
    assertFinite(pv, 'presentValue');
    assertFinite(rate, 'rate');
    if (periods < 1) throw new RangeError('periods must be at least 1');
    if (rate === 0) return pv / periods;
    const ordinary = (pv * rate) / (1 - (1 + rate) ** -periods);
    return due ? ordinary / (1 + rate) : ordinary;
}
