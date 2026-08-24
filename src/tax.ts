/**
 * Progressive tax over a bracket table.
 *
 * **No rates are baked in.** Every jurisdiction changes its bands every year,
 * and a library that ships them is wrong the January after it is published and
 * silently wrong for everyone who does not upgrade. Brackets come in as data,
 * from wherever you keep data that expires — a config file, a CMS, an API —
 * with the date you last checked them next to the numbers.
 */
import { assertFinite } from './types.js';

export interface TaxBracket {
    /** Upper bound of this band of taxable income. `null` for the top band. */
    upTo: number | null;
    /** Marginal rate for income inside this band, as a decimal fraction. */
    rate: number;
}

export interface TaxBand {
    from: number;
    /** `null` when the band is unbounded. */
    to: number | null;
    rate: number;
    /** Income falling inside this band. */
    taxable: number;
    /** Tax from this band alone. */
    tax: number;
}

export interface TaxResult {
    tax: number;
    /** What the next unit of income would be taxed at. */
    marginalRate: number;
    /** Tax as a share of the income taxed. Always below the marginal rate. */
    effectiveRate: number;
    /** Income after tax. */
    net: number;
    /** The per-band breakdown, which is the part that makes a result explainable. */
    bands: TaxBand[];
}

/**
 * Check a bracket table before trusting it. Returns the problems as strings,
 * empty when the table is sound.
 *
 * Worth running once when the table is loaded rather than never: an unsorted
 * or gapped table produces a number that looks entirely plausible.
 */
export function validateBrackets(brackets: readonly TaxBracket[]): string[] {
    const problems: string[] = [];
    if (brackets.length === 0) return ['bracket table is empty'];

    let previous = 0;
    brackets.forEach((band, index) => {
        if (!Number.isFinite(band.rate) || band.rate < 0 || band.rate > 1) {
            problems.push(`band ${index}: rate ${band.rate} is not a decimal fraction between 0 and 1`);
        }
        if (band.upTo === null) {
            if (index !== brackets.length - 1) problems.push(`band ${index}: only the last band may be unbounded`);
            return;
        }
        if (!Number.isFinite(band.upTo) || band.upTo <= previous) {
            problems.push(`band ${index}: upTo ${band.upTo} must be greater than the previous bound (${previous})`);
        }
        previous = band.upTo;
    });

    if (brackets[brackets.length - 1]?.upTo !== null) {
        problems.push('the last band must have upTo: null, or income above it is untaxed');
    }
    return problems;
}

/**
 * Tax on an income, band by band.
 *
 * The thing people get wrong about progressive tax — and the reason the
 * per-band breakdown is returned rather than just a total — is that entering a
 * higher band never taxes the income below it at the higher rate. Only the
 * slice inside each band is charged at that band's rate.
 */
export function progressiveTax(income: number, brackets: readonly TaxBracket[]): TaxResult {
    assertFinite(income, 'income');
    if (brackets.length === 0) throw new RangeError('progressiveTax needs at least one bracket');

    const taxable = Math.max(0, income);
    const bands: TaxBand[] = [];
    let tax = 0;
    let lower = 0;
    let marginalRate = brackets[0]?.rate ?? 0;

    for (const band of brackets) {
        const upper = band.upTo ?? Number.POSITIVE_INFINITY;
        const inBand = Math.max(0, Math.min(taxable, upper) - lower);
        const bandTax = inBand * band.rate;
        if (inBand > 0) {
            tax += bandTax;
            marginalRate = band.rate;
        }
        bands.push({ from: lower, to: band.upTo, rate: band.rate, taxable: inBand, tax: bandTax });
        lower = upper;
        if (taxable <= upper) break;
    }

    return {
        tax,
        marginalRate,
        effectiveRate: taxable > 0 ? tax / taxable : 0,
        net: income - tax,
        bands,
    };
}

/**
 * The income that leaves a given amount after tax — the reverse of
 * `progressiveTax`, solved band by band rather than numerically.
 *
 * Useful for "what salary do I need to take home 40,000", and for grossing up
 * a net payment.
 */
export function grossUp(netTarget: number, brackets: readonly TaxBracket[]): number {
    assertFinite(netTarget, 'netTarget');
    if (netTarget <= 0) return netTarget;

    let lower = 0;
    let taxSoFar = 0;
    for (const band of brackets) {
        const upper = band.upTo ?? Number.POSITIVE_INFINITY;
        const netAtTop = upper === Number.POSITIVE_INFINITY ? Number.POSITIVE_INFINITY : upper - (taxSoFar + (upper - lower) * band.rate);
        if (netTarget <= netAtTop) {
            // net = gross·(1 − rate) − taxSoFar + lower·rate, rearranged for gross.
            if (band.rate >= 1) return lower; // a 100% band: no gross reaches past it
            return (netTarget + taxSoFar - lower * band.rate) / (1 - band.rate);
        }
        taxSoFar += (upper - lower) * band.rate;
        lower = upper;
    }
    return netTarget;
}

/**
 * A flat rate applied above an allowance — the shape of most social insurance
 * charges, and of a capped contribution such as US Social Security.
 */
export function cappedRate(income: number, rate: number, options: { allowance?: number; ceiling?: number } = {}): number {
    const { allowance = 0, ceiling = Number.POSITIVE_INFINITY } = options;
    assertFinite(income, 'income');
    assertFinite(rate, 'rate');
    const chargeable = Math.max(0, Math.min(income, ceiling) - allowance);
    return chargeable * rate;
}
