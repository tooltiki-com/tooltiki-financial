/**
 * Compound growth, with and without regular contributions.
 *
 * The part worth getting right is not the exponent — it is whether the
 * contribution lands before or after the period's growth. Over thirty years
 * that single choice moves the answer by a full year's contribution, and it is
 * the difference between an annuity due and an ordinary annuity.
 */
import { assertFinite, assertPositive } from './types.js';

export interface FutureValueInput {
    presentValue: number;
    /** Nominal annual rate as a decimal fraction. */
    annualRate: number;
    years: number;
    /** Default 1. Use 12 for monthly compounding. */
    compoundsPerYear?: number;
}

export function futureValue(input: FutureValueInput): number {
    const { presentValue, annualRate, years } = input;
    const perYear = input.compoundsPerYear ?? 1;
    assertFinite(presentValue, 'presentValue');
    assertFinite(annualRate, 'annualRate');
    assertFinite(years, 'years');
    assertPositive(perYear, 'compoundsPerYear');
    return presentValue * (1 + annualRate / perYear) ** (perYear * years);
}

export function presentValue(input: { futureValue: number; annualRate: number; years: number; compoundsPerYear?: number }): number {
    const perYear = input.compoundsPerYear ?? 1;
    assertFinite(input.futureValue, 'futureValue');
    assertFinite(input.annualRate, 'annualRate');
    assertPositive(perYear, 'compoundsPerYear');
    return input.futureValue / (1 + input.annualRate / perYear) ** (perYear * input.years);
}

export interface CompoundInput {
    /** The starting balance. May be zero. */
    principal: number;
    /** Added every contribution period. Default 0. */
    contribution?: number;
    /** How often a contribution is made. Default 12. */
    contributionsPerYear?: number;
    /** Nominal annual rate as a decimal fraction. */
    annualRate: number;
    years: number;
    /** How often interest is added. Default 12. */
    compoundsPerYear?: number;
    /**
     * Contributions arriving at the start of each period rather than the end —
     * an annuity due. Each contribution then earns one extra period of growth.
     */
    contributeAtStart?: boolean;
    /** Annual price inflation, for the "in today's money" figure. Default 0. */
    inflation?: number;
}

export interface CompoundYear {
    year: number;
    /** Balance at the start of the year. */
    start: number;
    contributed: number;
    interest: number;
    end: number;
    /** `end`, deflated to the money of year zero. */
    endInTodaysMoney: number;
}

export interface CompoundResult {
    final: number;
    /** `final` expressed in the purchasing power of today. */
    finalInTodaysMoney: number;
    /** Principal plus every contribution — the money you put in. */
    contributed: number;
    /** Everything the money earned by itself. */
    interest: number;
    years: CompoundYear[];
}

/**
 * Grow a balance with regular contributions, year by year.
 *
 * Contribution and compounding frequencies are allowed to differ, because in
 * practice they do — a monthly deposit into an account that compounds daily.
 * The stated compounding is converted to a per-contribution factor so the two
 * line up exactly rather than approximately.
 */
export function compound(input: CompoundInput): CompoundResult {
    const {
        principal,
        contribution = 0,
        contributionsPerYear = 12,
        annualRate,
        years,
        compoundsPerYear = 12,
        contributeAtStart = false,
        inflation = 0,
    } = input;

    assertFinite(principal, 'principal');
    assertFinite(contribution, 'contribution');
    assertFinite(annualRate, 'annualRate');
    assertPositive(contributionsPerYear, 'contributionsPerYear');
    assertPositive(compoundsPerYear, 'compoundsPerYear');
    if (!Number.isFinite(years) || years < 0) throw new RangeError('years must not be negative');
    if (years > 200) throw new RangeError('years must be 200 or fewer');

    // The growth factor for one contribution period that reproduces the stated
    // compounding frequency exactly.
    const periodRate = (1 + annualRate / compoundsPerYear) ** (compoundsPerYear / contributionsPerYear) - 1;

    const rows: CompoundYear[] = [];
    let balance = principal;
    let contributed = principal;

    const wholeYears = Math.ceil(years);
    for (let year = 1; year <= wholeYears; year++) {
        const start = balance;
        let added = 0;
        let earned = 0;
        // The final year may be a partial one.
        const periods = Math.round(Math.min(1, years - (year - 1)) * contributionsPerYear);
        for (let p = 0; p < periods; p++) {
            if (contributeAtStart) {
                balance += contribution;
                added += contribution;
            }
            const gain = balance * periodRate;
            balance += gain;
            earned += gain;
            if (!contributeAtStart) {
                balance += contribution;
                added += contribution;
            }
        }
        contributed += added;
        const deflator = (1 + inflation) ** year;
        rows.push({ year, start, contributed: added, interest: earned, end: balance, endInTodaysMoney: balance / deflator });
    }

    const deflator = (1 + inflation) ** years;
    return {
        final: balance,
        finalInTodaysMoney: balance / deflator,
        contributed,
        interest: balance - contributed,
        years: rows,
    };
}

/**
 * Compound annual growth rate: the single steady rate that would take a
 * starting value to an ending one. The honest way to describe a return that
 * was in fact lumpy.
 */
export function cagr(startValue: number, endValue: number, years: number): number {
    assertPositive(startValue, 'startValue');
    assertPositive(years, 'years');
    if (endValue <= 0) throw new RangeError('endValue must be positive');
    return (endValue / startValue) ** (1 / years) - 1;
}

/**
 * Years to double, the mental-arithmetic version. Accurate to within a few
 * months for rates between about 6% and 10%, and drifting either side of that
 * — use `yearsToDouble` when the answer matters.
 */
export function ruleOf72(annualRate: number): number {
    assertPositive(annualRate, 'annualRate');
    return 0.72 / annualRate;
}

/** Years to double, exactly. */
export function yearsToDouble(annualRate: number, compoundsPerYear = 1): number {
    assertPositive(annualRate, 'annualRate');
    assertPositive(compoundsPerYear, 'compoundsPerYear');
    return Math.log(2) / (compoundsPerYear * Math.log(1 + annualRate / compoundsPerYear));
}

/**
 * The return after inflation, by Fisher rather than by subtraction.
 *
 * 7% nominal against 3% inflation is 3.88% real, not 4% — the difference is
 * small in one year and compounds into a real gap over thirty.
 */
export function realRate(nominalRate: number, inflationRate: number): number {
    assertFinite(nominalRate, 'nominalRate');
    assertFinite(inflationRate, 'inflationRate');
    if (inflationRate <= -1) throw new RangeError('inflationRate must be greater than -1');
    return (1 + nominalRate) / (1 + inflationRate) - 1;
}
