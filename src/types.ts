/**
 * Shared types, and the one convention that matters most.
 *
 * **Every rate in this library is a decimal fraction.** 6.5% is `0.065`, never
 * `6.5`. This is the same convention Excel and most financial libraries use,
 * and mixing the two is the single most common way to be wrong by a factor of
 * a hundred. `fromPercent(6.5)` is there for when your input arrives as a
 * percentage, which — if it came from a form field — it usually does.
 */

/** 6.5% becomes 0.065. */
export function fromPercent(percentage: number): number {
    return percentage / 100;
}

/** 0.065 becomes 6.5. */
export function toPercent(rate: number): number {
    return rate * 100;
}

export interface LoanTerms {
    /** The amount borrowed, before any fees. */
    principal: number;
    /** Nominal annual rate as a decimal fraction. 0.065 is 6.5%. */
    annualRate: number;
    /** Total number of payments over the life of the loan. */
    periods: number;
    /** Default 12. Set 1 for annual, 26 for fortnightly, 52 for weekly. */
    paymentsPerYear?: number;
}

export function assertPositive(value: number, name: string): void {
    if (!Number.isFinite(value) || value <= 0) {
        throw new RangeError(`${name} must be a positive, finite number (got ${value})`);
    }
}

export function assertFinite(value: number, name: string): void {
    if (!Number.isFinite(value)) {
        throw new RangeError(`${name} must be a finite number (got ${value})`);
    }
}

/**
 * The rate applied to one payment period.
 *
 * Loans quote a nominal annual rate and divide it, rather than taking the
 * twelfth root — a 12% loan charges 1% a month, not 0.9489%. That is a
 * convention, not arithmetic, and it is why the effective annual rate on that
 * loan is 12.68% rather than 12%. See `effectiveAnnualRate`.
 */
export function periodicRate(annualRate: number, paymentsPerYear: number): number {
    assertFinite(annualRate, 'annualRate');
    assertPositive(paymentsPerYear, 'paymentsPerYear');
    return annualRate / paymentsPerYear;
}
