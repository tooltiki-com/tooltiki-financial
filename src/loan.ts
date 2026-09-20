/**
 * Amortising loans.
 *
 * The payment formula is three lines. The reason this module is longer than
 * three lines is everything around it: what the balance is after 47 payments,
 * what an extra 200 a month actually saves, why the last instalment is not a
 * full one, and the fact that a large part of the world repays linearly rather
 * than by annuity.
 */
import { assertFinite, assertPositive, periodicRate, type LoanTerms } from './types.js';
import { roundMoney } from './money.js';

/**
 * Round up to the currency unit, without letting a float that is a hair above
 * an exact value push it to the next unit — 1419.4700000000003 must ceil to
 * 1419.47, not 1419.48.
 */
function ceilMoney(value: number, decimals: number): number {
    const factor = 10 ** decimals;
    const scaled = Number((value * factor).toPrecision(15));
    return Math.ceil(scaled) / factor;
}

function resolve(terms: LoanTerms): { principal: number; rate: number; periods: number; perYear: number } {
    assertPositive(terms.principal, 'principal');
    assertFinite(terms.annualRate, 'annualRate');
    if (terms.annualRate < 0) throw new RangeError('annualRate must not be negative');
    if (!Number.isFinite(terms.periods) || terms.periods < 1) {
        throw new RangeError(`periods must be at least 1 (got ${terms.periods})`);
    }
    const perYear = terms.paymentsPerYear ?? 12;
    assertPositive(perYear, 'paymentsPerYear');
    return {
        principal: terms.principal,
        rate: periodicRate(terms.annualRate, perYear),
        periods: Math.round(terms.periods),
        perYear,
    };
}

/**
 * The level payment that clears an amortising loan.
 *
 *     payment = P · r / (1 − (1 + r)^−n)
 *
 * A zero-rate loan is not a special case of that formula — it divides by zero
 * — so it is handled as what it is: the principal split evenly.
 */
export function payment(terms: LoanTerms): number {
    const { principal, rate, periods } = resolve(terms);
    if (rate === 0) return principal / periods;
    return (principal * rate) / (1 - (1 + rate) ** -periods);
}

/**
 * The loan a given payment supports — `payment` run backwards, and the
 * arithmetic underneath every "how much can I borrow?" figure.
 *
 *     P = PMT · (1 − (1 + r)^−n) / r
 *
 * It answers what the payment can carry, not what a lender will offer: that
 * also depends on income multiples and stress-test rates no formula contains.
 */
export function principalFromPayment(input: Omit<LoanTerms, 'principal'> & { payment: number }): number {
    assertPositive(input.payment, 'payment');
    const { rate, periods } = resolve({ ...input, principal: 1 });
    if (rate === 0) return input.payment * periods;
    return (input.payment * (1 - (1 + rate) ** -periods)) / rate;
}

/**
 * What is still owed after `afterPeriods` payments, in closed form rather than
 * by walking the schedule.
 *
 *     B = P(1 + r)^k − PMT · ((1 + r)^k − 1) / r
 */
export function remainingBalance(terms: LoanTerms, afterPeriods: number): number {
    const { principal, rate, periods } = resolve(terms);
    const k = Math.max(0, Math.min(Math.round(afterPeriods), periods));
    const instalment = payment(terms);
    if (rate === 0) return Math.max(0, principal - instalment * k);
    const growth = (1 + rate) ** k;
    return Math.max(0, principal * growth - instalment * ((growth - 1) / rate));
}

/** Interest paid over the whole term, assuming every payment is made on time. */
export function totalInterest(terms: LoanTerms): number {
    const { principal, periods } = resolve(terms);
    return Math.max(0, payment(terms) * periods - principal);
}

/** The payment on a loan where only interest is paid and the principal is not touched. */
export function interestOnlyPayment(terms: LoanTerms): number {
    const { principal, rate } = resolve(terms);
    return principal * rate;
}

export interface AmortisationRow {
    /** 1-based. */
    period: number;
    payment: number;
    interest: number;
    principal: number;
    /** Owed after this payment. */
    balance: number;
    cumulativeInterest: number;
    cumulativePrincipal: number;
}

export interface AmortisationOptions {
    /**
     * Paid on top of the scheduled instalment, every period. This is the
     * question most people actually arrive with, and the answer is usually
     * more dramatic than they expect.
     */
    extraPayment?: number;
    /** The first period the extra applies to. 1-based, default 1. */
    extraFrom?: number;
    /**
     * Round every figure to this many decimals as the schedule is built, the
     * way a lender's ledger does. `null` keeps full precision. Default 2.
     */
    decimals?: number | null;
}

export interface AmortisationResult {
    /** The scheduled instalment, before any extra. */
    payment: number;
    rows: AmortisationRow[];
    /** Periods actually taken, which is fewer than the term when extra is paid. */
    periods: number;
    totalInterest: number;
    totalPaid: number;
    /** Interest avoided, versus the same loan with no extra payment. */
    interestSaved: number;
    /** Periods cut off the term. */
    periodsSaved: number;
}

/**
 * The full schedule, row by row.
 *
 * Two details that separate a real schedule from a spreadsheet approximation:
 * the final instalment is whatever clears the balance rather than a full
 * payment, and each row is rounded as it is written, so the rows add up to the
 * totals exactly instead of drifting a few cents apart over 360 months.
 */
export function amortise(terms: LoanTerms, options: AmortisationOptions = {}): AmortisationResult {
    const { principal, rate, periods } = resolve(terms);
    const { extraPayment = 0, extraFrom = 1, decimals = 2 } = options;
    if (extraPayment < 0) throw new RangeError('extraPayment must not be negative');

    const exact = payment(terms);
    const round = (value: number) => (decimals === null ? value : roundMoney(value, decimals));
    const cent = decimals === null ? 1e-9 : 0.5 * 10 ** -decimals;

    // Charge the instalment rounded *up* to the currency unit, which is what a
    // lender does and is not merely cosmetic. Rounded to nearest, a long loan
    // at a high rate repays less than half a cent of principal in its early
    // periods — that rounds to zero, the balance never moves, and the schedule
    // runs to its cap having repaid nothing. Rounding up guarantees every
    // period takes at least one unit off the debt.
    const instalment = decimals === null ? exact : ceilMoney(exact, decimals);

    const rows: AmortisationRow[] = [];
    let balance = round(principal);
    let cumulativeInterest = 0;
    let cumulativePrincipal = 0;

    // An extra payment shortens the term, so the loop is bounded by the balance
    // rather than by the term. The cap is a guard against a pathological rate,
    // not an expected exit.
    const cap = Math.ceil(periods) + 1;
    for (let period = 1; period <= cap && balance > cent; period++) {
        const interest = round(balance * rate);
        const extra = period >= extraFrom ? extraPayment : 0;
        const due = instalment + extra;
        // The last instalment is whatever is left, not a full payment.
        const paid = round(Math.min(due, balance + interest));
        const toPrincipal = round(paid - interest);
        balance = round(balance - toPrincipal);
        cumulativeInterest = round(cumulativeInterest + interest);
        cumulativePrincipal = round(cumulativePrincipal + toPrincipal);
        rows.push({ period, payment: paid, interest, principal: toPrincipal, balance, cumulativeInterest, cumulativePrincipal });
    }

    // A schedule that does not end at zero is not a schedule. Rounding the
    // instalment up should make this unreachable; if some combination of rate,
    // term and precision still gets here, say so rather than hand back rows
    // whose totals mean nothing.
    if (balance > cent) {
        throw new RangeError(
            `This loan does not amortise at ${decimals} decimal places: ${round(balance)} would still be owed after ${rows.length} payments. ` +
                'Check the rate and term, or pass { decimals: null } to keep full precision.',
        );
    }

    const totalPaid = rows.reduce((sum, row) => sum + row.payment, 0);

    // Measure the saving against the same schedule, not against the closed-form
    // `payment × periods`. That overstates the interest by whatever the final
    // instalment falls short of a full one, so differencing the two would
    // report a saving a few units larger than actually running both.
    const baseline = extraPayment > 0 ? amortise(terms, { decimals }).totalInterest : cumulativeInterest;

    return {
        payment: round(instalment),
        rows,
        periods: rows.length,
        totalInterest: cumulativeInterest,
        totalPaid: round(totalPaid),
        interestSaved: extraPayment > 0 ? round(baseline - cumulativeInterest) : 0,
        periodsSaved: extraPayment > 0 ? periods - rows.length : 0,
    };
}

/**
 * A linear (straight-line) repayment schedule, where the same slice of
 * principal is repaid every period and the interest falls with the balance —
 * so the instalment starts high and shrinks.
 *
 * This is the standard alternative to an annuity across much of continental
 * Europe (a Dutch *lineaire hypotheek*, a German *Tilgungsdarlehen*). It costs
 * less interest overall and more in the early years, which is exactly the
 * trade-off worth being able to show someone.
 */
export function linearSchedule(terms: LoanTerms, options: { decimals?: number | null } = {}): AmortisationResult {
    const { principal, rate, periods } = resolve(terms);
    const { decimals = 2 } = options;
    const round = (value: number) => (decimals === null ? value : roundMoney(value, decimals));

    const perPeriod = principal / periods;
    const rows: AmortisationRow[] = [];
    let balance = round(principal);
    let cumulativeInterest = 0;
    let cumulativePrincipal = 0;

    for (let period = 1; period <= periods; period++) {
        const interest = round(balance * rate);
        // The final row repays whatever remains, so rounding cannot leave a
        // stray cent outstanding at the end.
        const toPrincipal = period === periods ? balance : round(perPeriod);
        const paid = round(interest + toPrincipal);
        balance = round(balance - toPrincipal);
        cumulativeInterest = round(cumulativeInterest + interest);
        cumulativePrincipal = round(cumulativePrincipal + toPrincipal);
        rows.push({ period, payment: paid, interest, principal: toPrincipal, balance, cumulativeInterest, cumulativePrincipal });
    }

    const totalPaid = rows.reduce((sum, row) => sum + row.payment, 0);
    return {
        payment: rows[0]?.payment ?? 0,
        rows,
        periods: rows.length,
        totalInterest: cumulativeInterest,
        totalPaid: round(totalPaid),
        interestSaved: 0,
        periodsSaved: 0,
    };
}

/**
 * How much of the term an extra payment removes, without building the schedule.
 * Returns the number of periods the loan actually runs for.
 */
export function payoffPeriods(terms: LoanTerms, extraPayment: number): number {
    if (extraPayment <= 0) return resolve(terms).periods;
    return amortise(terms, { extraPayment }).periods;
}
