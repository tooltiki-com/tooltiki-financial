import test from 'node:test';
import assert from 'node:assert/strict';
import {
    amortise,
    interestOnlyPayment,
    linearSchedule,
    payment,
    payoffPeriods,
    remainingBalance,
    totalInterest,
} from '../dist/esm/index.js';

const close = (actual, expected, tolerance = 0.01) =>
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

test('payment matches published reference figures', () => {
    // The textbook 30-year example, and Excel's PMT for the same inputs.
    close(payment({ principal: 200_000, annualRate: 0.065, periods: 360 }), 1264.14);
    close(payment({ principal: 300_000, annualRate: 0.05, periods: 360 }), 1610.46);
});

test('the payment stream discounts back to exactly the principal', () => {
    // Stronger than any single reference figure: whatever the inputs, the
    // present value of the payments has to be the amount borrowed.
    for (const terms of [
        { principal: 25_000, annualRate: 0.0499, periods: 60 },
        { principal: 1_250_000, annualRate: 0.031, periods: 240 },
        { principal: 800, annualRate: 0.244, periods: 18, paymentsPerYear: 26 },
    ]) {
        const instalment = payment(terms);
        const r = terms.annualRate / (terms.paymentsPerYear ?? 12);
        let discounted = 0;
        for (let t = 1; t <= terms.periods; t++) discounted += instalment / (1 + r) ** t;
        close(discounted, terms.principal, 1e-6);
    }
});

test('a zero-rate loan divides evenly rather than dividing by zero', () => {
    assert.equal(payment({ principal: 12_000, annualRate: 0, periods: 24 }), 500);
    assert.equal(totalInterest({ principal: 12_000, annualRate: 0, periods: 24 }), 0);
});

test('payment scales with the payment frequency', () => {
    const monthly = payment({ principal: 100_000, annualRate: 0.06, periods: 120, paymentsPerYear: 12 });
    const weekly = payment({ principal: 100_000, annualRate: 0.06, periods: 520, paymentsPerYear: 52 });
    // Roughly a twelfth versus a fifty-second of a year's payments.
    close(weekly * 52, monthly * 12, 400);
});

test('bad terms are refused rather than returning NaN', () => {
    assert.throws(() => payment({ principal: 0, annualRate: 0.05, periods: 12 }), RangeError);
    assert.throws(() => payment({ principal: 1000, annualRate: -0.01, periods: 12 }), RangeError);
    assert.throws(() => payment({ principal: 1000, annualRate: 0.05, periods: 0 }), RangeError);
});

test('the schedule clears the balance exactly, and adds up to the totals', () => {
    const terms = { principal: 200_000, annualRate: 0.065, periods: 360 };
    const result = amortise(terms);

    assert.equal(result.periods, 360);
    assert.equal(result.rows.at(-1).balance, 0, 'the last payment leaves nothing owing');

    // The rows are rounded as they are written, so they must reconcile to the
    // totals exactly rather than drifting a few cents over 360 months.
    const interestFromRows = result.rows.reduce((sum, row) => sum + row.interest, 0);
    const principalFromRows = result.rows.reduce((sum, row) => sum + row.principal, 0);
    close(interestFromRows, result.totalInterest, 0.005);
    close(principalFromRows, terms.principal, 0.005);
    close(result.totalPaid, terms.principal + result.totalInterest, 0.02);
});

test('the last instalment is whatever is left, not a full payment', () => {
    const result = amortise({ principal: 5000, annualRate: 0.09, periods: 24 });
    const last = result.rows.at(-1);
    assert.ok(last.payment <= result.payment + 0.01, 'never more than a full payment');
    assert.equal(last.balance, 0);
});

test('interest falls and principal rises across the schedule', () => {
    const rows = amortise({ principal: 100_000, annualRate: 0.06, periods: 120 }).rows;
    for (let i = 1; i < rows.length; i++) {
        assert.ok(rows[i].interest <= rows[i - 1].interest + 1e-9, `interest rose at period ${i}`);
        assert.ok(rows[i].principal >= rows[i - 1].principal - 1e-9, `principal fell at period ${i}`);
    }
});

test('an extra payment shortens the term and reports what it saved', () => {
    const terms = { principal: 200_000, annualRate: 0.065, periods: 360 };
    const plain = amortise(terms);
    const extra = amortise(terms, { extraPayment: 200 });

    assert.ok(extra.periods < plain.periods, 'finishes sooner');
    assert.ok(extra.totalInterest < plain.totalInterest, 'costs less interest');
    assert.equal(extra.periodsSaved, plain.periods - extra.periods);
    close(extra.interestSaved, plain.totalInterest - extra.totalInterest, 0.02);
    assert.equal(extra.rows.at(-1).balance, 0);

    // 200 a month on this loan is worth well over five years.
    assert.ok(extra.periodsSaved > 60, `saved only ${extra.periodsSaved} periods`);
});

test('an extra payment starting later saves less than one starting now', () => {
    const terms = { principal: 150_000, annualRate: 0.07, periods: 360 };
    const early = amortise(terms, { extraPayment: 300, extraFrom: 1 });
    const late = amortise(terms, { extraPayment: 300, extraFrom: 121 });
    assert.ok(early.interestSaved > late.interestSaved);
    assert.ok(early.periods < late.periods);
});

test('remainingBalance agrees with walking the schedule', () => {
    const terms = { principal: 250_000, annualRate: 0.055, periods: 360 };
    const rows = amortise(terms, { decimals: null }).rows;
    for (const k of [1, 12, 60, 180, 359, 360]) {
        close(remainingBalance(terms, k), rows[k - 1].balance, 0.02);
    }
    assert.equal(remainingBalance(terms, 0), terms.principal);
    // Asking past the end of the term is answered, not thrown at.
    assert.equal(remainingBalance(terms, 999), remainingBalance(terms, 360));
});

test('interest-only pays the interest and none of the principal', () => {
    const terms = { principal: 240_000, annualRate: 0.05, periods: 360 };
    close(interestOnlyPayment(terms), 1000);
    assert.ok(interestOnlyPayment(terms) < payment(terms));
});

test('a linear schedule starts higher, ends lower, and costs less overall', () => {
    const terms = { principal: 300_000, annualRate: 0.04, periods: 360 };
    const linear = linearSchedule(terms);
    const annuity = amortise(terms);

    assert.equal(linear.periods, 360);
    assert.equal(linear.rows.at(-1).balance, 0);
    assert.ok(linear.rows[0].payment > annuity.payment, 'the first instalment is higher');
    assert.ok(linear.rows.at(-1).payment < annuity.payment, 'the last is lower');
    assert.ok(linear.totalInterest < annuity.totalInterest, 'less interest overall');

    // The principal slice is constant, which is the whole idea.
    const first = linear.rows[0].principal;
    for (const row of linear.rows.slice(0, -1)) close(row.principal, first, 0.01);
    close(
        linear.rows.reduce((sum, row) => sum + row.principal, 0),
        terms.principal,
        0.005,
    );
});

test('payoffPeriods is the schedule length without building one', () => {
    const terms = { principal: 20_000, annualRate: 0.08, periods: 60 };
    assert.equal(payoffPeriods(terms, 0), 60);
    assert.equal(payoffPeriods(terms, 150), amortise(terms, { extraPayment: 150 }).periods);
});

test('full precision is available when the rounding is someone else’s job', () => {
    const exact = amortise({ principal: 1000, annualRate: 0.1, periods: 12 }, { decimals: null });
    assert.ok(Math.abs(exact.rows[0].interest - 1000 * (0.1 / 12)) < 1e-12);
});

test('a schedule always clears the balance, or refuses to pretend it did', () => {
    // Regression. A 40-year loan of 1,000 at 30% repays 0.018 cents in its
    // first period. Rounded to the nearest cent that is zero, so the balance
    // never moved and amortise returned 481 rows that repaid nothing at all,
    // with a totalInterest and totalPaid that meant nothing.
    const stalling = { principal: 1000, annualRate: 0.3, periods: 480 };
    const result = amortise(stalling);
    assert.equal(result.rows.at(-1).balance, 0);
    close(
        result.rows.reduce((sum, row) => sum + row.principal, 0),
        1000,
        0.005,
    );
    // The instalment is rounded up to the cent, which is what a lender charges
    // and what guarantees every period takes something off the debt.
    assert.equal(result.payment, 25.01);
    assert.ok(payment(stalling) < 25.01, 'the exact figure is below the charged one');
});

test('a loan that cannot be a cent-precision schedule is refused, not faked', () => {
    // Here rounding the instalment up and rounding the interest land on the
    // same cent, so no whole cent of principal is ever repaid. That schedule
    // does not exist at this precision, and saying so beats inventing it.
    const impossible = { principal: 355_203, annualRate: 0.26855268490899015, periods: 174, paymentsPerYear: 2 };
    assert.throws(() => amortise(impossible), RangeError);
    // Full precision has no such limit.
    const exact = amortise(impossible, { decimals: null });
    assert.equal(exact.rows.at(-1).balance, 0);
});

test('every plausible loan clears and reconciles', () => {
    // Deterministic sweep across the shapes real products take.
    for (const principal of [100, 7500, 250_000, 1_800_000]) {
        for (const annualRate of [0.001, 0.035, 0.089, 0.245]) {
            for (const [periods, paymentsPerYear] of [[12, 12], [60, 12], [360, 12], [520, 52], [30, 1]]) {
                const terms = { principal, annualRate, periods, paymentsPerYear };
                const result = amortise(terms);
                assert.equal(result.rows.at(-1).balance, 0, JSON.stringify(terms));
                close(result.rows.reduce((s, r) => s + r.principal, 0), principal, 0.005);
                close(result.totalPaid, principal + result.totalInterest, 0.02);
            }
        }
    }
});
