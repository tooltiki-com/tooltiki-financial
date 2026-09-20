/**
 * Saving towards a number, and spending one down.
 *
 * `compound` answers "what does this become?". These answer the questions
 * people actually arrive with, which run the other way: how much a month gets
 * me there, how long until I am there, and — once there — how long it lasts.
 *
 * The saving half uses exactly the period rate `compound` uses, so a
 * contribution solved for here and fed back into `compound` lands on the
 * target rather than near it.
 */
import { assertFinite, assertPositive } from './types.js';

interface Schedule {
    /** Nominal annual rate as a decimal fraction. */
    annualRate: number;
    /** How often interest is added. Default 12. */
    compoundsPerYear?: number;
}

/** The growth over one payment period that reproduces the stated compounding exactly. */
function periodRateFor(annualRate: number, compoundsPerYear: number, paymentsPerYear: number): number {
    assertFinite(annualRate, 'annualRate');
    assertPositive(compoundsPerYear, 'compoundsPerYear');
    assertPositive(paymentsPerYear, 'paymentsPerYear');
    const base = 1 + annualRate / compoundsPerYear;
    if (base <= 0) throw new RangeError('annualRate loses more than everything in one compounding period');
    return base ** (compoundsPerYear / paymentsPerYear) - 1;
}

/** Contribution periods in a span of years, counted the way `compound` counts them. */
function periodsIn(years: number, perYear: number): number {
    const whole = Math.floor(years);
    return whole * Math.round(perYear) + Math.round((years - whole) * perYear);
}

export interface RequiredContributionInput extends Schedule {
    /** The balance to reach. */
    target: number;
    /** What is already saved. Default 0. */
    principal?: number;
    years: number;
    /** Default 12. */
    contributionsPerYear?: number;
    /** Contributions at the start of each period rather than the end. */
    contributeAtStart?: boolean;
}

/**
 * The regular contribution that reaches a target balance in a given time.
 *
 * Returns 0 when the principal gets there by growth alone — a negative
 * contribution would be a withdrawal, which is a different question.
 */
export function requiredContribution(input: RequiredContributionInput): number {
    const { target, principal = 0, years, contributionsPerYear = 12, compoundsPerYear = 12, contributeAtStart = false } = input;
    assertFinite(target, 'target');
    assertFinite(principal, 'principal');
    assertPositive(years, 'years');
    if (years > 200) throw new RangeError('years must be 200 or fewer');

    const rate = periodRateFor(input.annualRate, compoundsPerYear, contributionsPerYear);
    const periods = periodsIn(years, contributionsPerYear);
    if (periods < 1) throw new RangeError('years is shorter than one contribution period');

    const growth = (1 + rate) ** periods;
    const shortfall = target - principal * growth;
    if (shortfall <= 0) return 0;

    // What one unit per period becomes: the future value of an annuity.
    const perUnit = rate === 0 ? periods : ((growth - 1) / rate) * (contributeAtStart ? 1 + rate : 1);
    return shortfall / perUnit;
}

export interface TimeToTargetInput extends Schedule {
    target: number;
    /** What is already saved. Default 0. */
    principal?: number;
    /** Added every contribution period. Default 0. */
    contribution?: number;
    /** Default 12. */
    contributionsPerYear?: number;
    contributeAtStart?: boolean;
}

export interface TimeToTarget {
    /** Whole contribution periods until the balance first reaches the target. */
    periods: number;
    years: number;
}

/**
 * How long until a balance reaches a target, in closed form.
 *
 * Returns `null` when it never does: nothing going in and nothing earned, or a
 * negative rate eroding the balance towards a ceiling below the target.
 */
export function timeToTarget(input: TimeToTargetInput): TimeToTarget | null {
    const { target, principal = 0, contribution = 0, contributionsPerYear = 12, compoundsPerYear = 12, contributeAtStart = false } = input;
    assertFinite(target, 'target');
    assertFinite(principal, 'principal');
    assertFinite(contribution, 'contribution');

    const rate = periodRateFor(input.annualRate, compoundsPerYear, contributionsPerYear);
    if (target <= principal) return { periods: 0, years: 0 };

    let exact: number;
    if (rate === 0) {
        if (contribution <= 0) return null;
        exact = (target - principal) / contribution;
    } else {
        // B(n) = (P + c/r)(1 + r)^n − c/r, so the target is a ratio of two
        // offsets from −c/r. A ratio at or below zero means that offset is a
        // ceiling (or a floor) the balance never crosses.
        const offset = (contribution * (contributeAtStart ? 1 + rate : 1)) / rate;
        const ratio = (target + offset) / (principal + offset);
        if (!(ratio > 0) || !Number.isFinite(ratio)) return null;
        exact = Math.log(ratio) / Math.log1p(rate);
        if (!(exact > 0)) return null;
    }

    // A hair under a whole period is that period, not the next one.
    const periods = Math.ceil(exact - 1e-9);
    return { periods, years: periods / contributionsPerYear };
}

export interface DrawdownInput extends Schedule {
    /** The pot being spent. */
    balance: number;
    /** Taken out every period, in today's money. */
    withdrawal: number;
    /** Default 12. */
    withdrawalsPerYear?: number;
    /** Withdrawals at the start of each period rather than the end. */
    withdrawAtStart?: boolean;
    /**
     * Annual rate the withdrawal rises by, so it keeps buying the same things.
     * Applied smoothly every period rather than as a yearly step. Default 0.
     */
    inflation?: number;
}

export interface DrawdownResult {
    /**
     * True when the pot outlives any horizon: growth covers the withdrawal and
     * keeps covering it as the withdrawal rises. The other fields are then
     * `Infinity`.
     */
    perpetual: boolean;
    /** Withdrawals made, counting a final partial one. */
    periods: number;
    years: number;
    totalWithdrawn: number;
    /** Everything the pot earned while it was being spent. */
    interestEarned: number;
}

const DRAWDOWN_PERIOD_CAP = 1_000_000;

/**
 * How long a pot lasts under regular withdrawals.
 *
 * The perpetual case is decided up front rather than by running out of
 * patience: the ratio of balance to withdrawal follows a straight-line map
 * with a positive slope, so if it does not fall in the first period it never
 * falls, and if it does fall it keeps falling until the pot is empty.
 */
export function drawdown(input: DrawdownInput): DrawdownResult {
    const { balance, withdrawal, withdrawalsPerYear = 12, compoundsPerYear = 12, withdrawAtStart = false, inflation = 0 } = input;
    assertPositive(balance, 'balance');
    assertPositive(withdrawal, 'withdrawal');
    assertFinite(inflation, 'inflation');
    if (inflation <= -1) throw new RangeError('inflation must be greater than -1');

    const rate = periodRateFor(input.annualRate, compoundsPerYear, withdrawalsPerYear);
    const rise = (1 + inflation) ** (1 / withdrawalsPerYear) - 1;

    const step = (pot: number, take: number): number => (withdrawAtStart ? (pot - take) * (1 + rate) : pot * (1 + rate) - take);

    // Balance per unit of withdrawal, before and after one period.
    const before = balance / withdrawal;
    const after = step(balance, withdrawal) / (withdrawal * (1 + rise));
    if (after >= before) {
        return {
            perpetual: true,
            periods: Number.POSITIVE_INFINITY,
            years: Number.POSITIVE_INFINITY,
            totalWithdrawn: Number.POSITIVE_INFINITY,
            interestEarned: Number.POSITIVE_INFINITY,
        };
    }

    let pot = balance;
    let take = withdrawal;
    let periods = 0;
    let totalWithdrawn = 0;
    while (pot > 0) {
        if (periods >= DRAWDOWN_PERIOD_CAP) throw new RangeError('drawdown did not finish within a million periods');
        periods++;
        // The last withdrawal is whatever is left, including the growth it
        // earns on the way to an end-of-period withdrawal.
        const available = withdrawAtStart ? pot : pot * (1 + rate);
        if (available <= take) {
            totalWithdrawn += available;
            pot = 0;
            break;
        }
        totalWithdrawn += take;
        pot = step(pot, take);
        take *= 1 + rise;
    }

    return {
        perpetual: false,
        periods,
        years: periods / withdrawalsPerYear,
        totalWithdrawn,
        interestEarned: totalWithdrawn - balance,
    };
}

export interface SustainableWithdrawalInput extends Schedule {
    balance: number;
    /** How long the pot has to last. */
    years: number;
    /** Default 12. */
    withdrawalsPerYear?: number;
    withdrawAtStart?: boolean;
    /** Annual rate the withdrawal rises by. Default 0. */
    inflation?: number;
}

/**
 * The first withdrawal that empties a pot in exactly the given time — level,
 * or rising with `inflation`. The present value of a growing annuity, solved
 * for the payment.
 *
 * This is arithmetic on a fixed return, not a safe withdrawal rate: it knows
 * nothing about sequence risk, which is what the 4% rule is actually about.
 */
export function sustainableWithdrawal(input: SustainableWithdrawalInput): number {
    const { balance, years, withdrawalsPerYear = 12, compoundsPerYear = 12, withdrawAtStart = false, inflation = 0 } = input;
    assertPositive(balance, 'balance');
    assertPositive(years, 'years');
    assertFinite(inflation, 'inflation');
    if (inflation <= -1) throw new RangeError('inflation must be greater than -1');

    const rate = periodRateFor(input.annualRate, compoundsPerYear, withdrawalsPerYear);
    const rise = (1 + inflation) ** (1 / withdrawalsPerYear) - 1;
    const periods = periodsIn(years, withdrawalsPerYear);
    if (periods < 1) throw new RangeError('years is shorter than one withdrawal period');

    // Present value of one unit, first paid at the end of period one.
    const perUnit =
        Math.abs(rate - rise) < 1e-14 ? periods / (1 + rate) : (1 - ((1 + rise) / (1 + rate)) ** periods) / (rate - rise);
    return balance / (perUnit * (withdrawAtStart ? 1 + rate : 1));
}
