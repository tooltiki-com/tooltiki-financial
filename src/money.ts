/**
 * Money, and the two places floating point embarrasses you.
 *
 * The first is rounding: `Math.round(1.005 * 100) / 100` is `1`, not `1.01`,
 * because 1.005 is really 1.00499999999999989. The second is splitting: a
 * hundred euros across three people is 33.33 each, which is 99.99, and the
 * missing cent has to go somewhere deliberate rather than vanish.
 *
 * Both are solved here rather than left to the caller to get wrong.
 */
import { assertFinite } from './types.js';

/**
 * Round half away from zero, without the binary-fraction surprises.
 *
 * Shifting through the exponent rather than multiplying sidesteps the case
 * where the product has already lost the digit you were about to round on.
 */
export function roundMoney(value: number, decimals = 2): number {
    assertFinite(value, 'value');
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 15) {
        throw new RangeError(`decimals must be an integer 0-15 (got ${decimals})`);
    }
    if (value === 0) return 0;
    const sign = value < 0 ? -1 : 1;
    const magnitude = Math.abs(value);
    const [mantissa, exponent = '0'] = magnitude.toExponential().split('e');
    const shifted = Number(`${mantissa}e${Number(exponent) + decimals}`);
    const rounded = Math.round(shifted);
    const [outMantissa, outExponent = '0'] = rounded.toExponential().split('e');
    return sign * Number(`${outMantissa}e${Number(outExponent) - decimals}`);
}

/** 12.34 becomes 1234. The integer form is the only one that adds up exactly. */
export function toMinorUnits(value: number, decimals = 2): number {
    return Math.round(roundMoney(value, decimals) * 10 ** decimals);
}

/** 1234 becomes 12.34. */
export function fromMinorUnits(minor: number, decimals = 2): number {
    return roundMoney(minor / 10 ** decimals, decimals);
}

/**
 * Split an amount by weights so the parts add up to exactly the total.
 *
 * Rounding each share independently loses or gains cents; this rounds each
 * share down and then hands the remaining cents, one at a time, to the shares
 * with the largest fractional part. Ties go to the earlier index, so the
 * result is deterministic and the same inputs always split the same way.
 *
 *     allocate(100, [1, 1, 1])   // [33.34, 33.33, 33.33]
 *     allocate(0.05, [3, 7])     // [0.02, 0.03]
 */
export function allocate(total: number, weights: readonly number[], decimals = 2): number[] {
    assertFinite(total, 'total');
    if (weights.length === 0) throw new RangeError('allocate needs at least one weight');
    if (weights.some((weight) => !Number.isFinite(weight) || weight < 0)) {
        throw new RangeError('weights must be finite and not negative');
    }
    const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
    if (weightTotal <= 0) throw new RangeError('weights must add up to more than zero');

    const totalMinor = toMinorUnits(total, decimals);
    const sign = totalMinor < 0 ? -1 : 1;
    const absTotal = Math.abs(totalMinor);

    const exact = weights.map((weight) => (absTotal * weight) / weightTotal);
    const shares = exact.map((value) => Math.floor(value));
    let remainder = absTotal - shares.reduce((sum, share) => sum + share, 0);

    // Hand out the leftover minor units to the largest fractional parts first.
    const order = exact
        .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
        .sort((a, b) => b.fraction - a.fraction || a.index - b.index);

    for (let i = 0; remainder > 0; i = (i + 1) % order.length) {
        const slot = order[i];
        if (!slot) break;
        shares[slot.index] = (shares[slot.index] as number) + 1;
        remainder--;
    }

    return shares.map((share) => fromMinorUnits(sign * share, decimals));
}

/**
 * Split evenly, with the odd cents landing on the first shares.
 * `splitEvenly(100, 3)` is `[33.34, 33.33, 33.33]`.
 */
export function splitEvenly(total: number, parts: number, decimals = 2): number[] {
    if (!Number.isInteger(parts) || parts < 1) throw new RangeError('parts must be a positive integer');
    return allocate(total, new Array<number>(parts).fill(1), decimals);
}

/** True when the parts add up to the total, to the given precision. */
export function sumsTo(parts: readonly number[], total: number, decimals = 2): boolean {
    const partsMinor = parts.reduce((sum, part) => sum + toMinorUnits(part, decimals), 0);
    return partsMinor === toMinorUnits(total, decimals);
}

export interface FormatMoneyOptions {
    /** ISO 4217 code, e.g. 'EUR'. Omit for a plain formatted number. */
    currency?: string;
    /** BCP 47 tag. Defaults to the runtime's locale. */
    locale?: string;
    decimals?: number;
    /** 'symbol' (default), 'code' or 'name'. */
    display?: 'symbol' | 'code' | 'name' | 'narrowSymbol';
}

/**
 * Format through `Intl`, never by hand. Thousands separators, decimal marks
 * and symbol placement all differ by locale, and a hand-rolled formatter gets
 * one of them wrong in every language it was not written in.
 */
export function formatMoney(value: number, options: FormatMoneyOptions = {}): string {
    const { currency, locale, decimals = 2, display = 'symbol' } = options;
    return new Intl.NumberFormat(locale, {
        ...(currency ? { style: 'currency', currency, currencyDisplay: display } : {}),
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
    }).format(value);
}
