/**
 * Inflation, from a published price index rather than from a rate.
 *
 * A single "average inflation" figure is a summary of the index, not a
 * substitute for it. Where you have the actual CPI or HICP values for the two
 * years, use them: the compounding of a rounded average over twenty years
 * drifts far enough to be visibly wrong.
 */
import { assertFinite, assertPositive } from './types.js';

export interface InflationResult {
    /** The same purchasing power, expressed in the later year's money. */
    value: number;
    /** Cumulative price change between the two points, as a decimal fraction. */
    change: number;
    /** The compound annual rate implied between the two points. */
    annualRate: number;
    years: number;
    /** What one unit of the earlier year's money is worth in the later year. */
    perUnit: number;
}

/**
 * Convert an amount between two points on a price index.
 *
 *     adjustByIndex(100, 100.0, 134.2, 20)
 *     // 134.20 in the later year's money, a 34.2% rise, 1.48% a year
 *
 * The indices are whatever the statistics office publishes; only their ratio
 * matters, so the base year is irrelevant as long as both come from the same
 * series.
 */
export function adjustByIndex(amount: number, fromIndex: number, toIndex: number, years = 0): InflationResult {
    assertFinite(amount, 'amount');
    assertPositive(fromIndex, 'fromIndex');
    assertPositive(toIndex, 'toIndex');
    const ratio = toIndex / fromIndex;
    return {
        value: amount * ratio,
        change: ratio - 1,
        annualRate: years > 0 ? ratio ** (1 / years) - 1 : 0,
        years,
        perUnit: ratio,
    };
}

/** The compound annual rate between two index values. */
export function inflationRate(fromIndex: number, toIndex: number, years: number): number {
    assertPositive(fromIndex, 'fromIndex');
    assertPositive(toIndex, 'toIndex');
    assertPositive(years, 'years');
    return (toIndex / fromIndex) ** (1 / years) - 1;
}

/** What something costing `amount` today costs after `years` at a steady rate. */
export function futurePrice(amount: number, annualRate: number, years: number): number {
    assertFinite(amount, 'amount');
    assertFinite(annualRate, 'annualRate');
    assertFinite(years, 'years');
    return amount * (1 + annualRate) ** years;
}

/**
 * What a fixed sum will buy after `years` of inflation, in today's money.
 * The other side of `futurePrice`, and the more uncomfortable one to look at.
 */
export function purchasingPower(amount: number, annualRate: number, years: number): number {
    assertFinite(amount, 'amount');
    assertFinite(annualRate, 'annualRate');
    assertFinite(years, 'years');
    if (annualRate <= -1) throw new RangeError('annualRate must be greater than -1');
    return amount / (1 + annualRate) ** years;
}

/** Years for money to lose half its purchasing power at a steady rate. */
export function yearsToHalveValue(annualRate: number): number {
    assertPositive(annualRate, 'annualRate');
    return Math.log(2) / Math.log(1 + annualRate);
}
