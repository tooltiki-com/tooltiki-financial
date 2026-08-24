import test from 'node:test';
import assert from 'node:assert/strict';
import {
    cagr,
    compound,
    futureValue,
    presentValue,
    realRate,
    ruleOf72,
    yearsToDouble,
} from '../dist/esm/index.js';

const close = (actual, expected, tolerance = 1e-6) =>
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

test('future and present value are inverses', () => {
    close(futureValue({ presentValue: 1000, annualRate: 0.05, years: 10 }), 1000 * 1.05 ** 10, 1e-9);
    close(futureValue({ presentValue: 1000, annualRate: 0.05, years: 10, compoundsPerYear: 12 }), 1000 * (1 + 0.05 / 12) ** 120, 1e-9);
    for (const perYear of [1, 4, 12]) {
        const fv = futureValue({ presentValue: 2500, annualRate: 0.07, years: 8, compoundsPerYear: perYear });
        close(presentValue({ futureValue: fv, annualRate: 0.07, years: 8, compoundsPerYear: perYear }), 2500, 1e-9);
    }
});

test('compound with contributions matches the closed-form annuity', () => {
    const input = { principal: 1000, contribution: 100, annualRate: 0.05, years: 10 };
    const result = compound(input);

    // FV = P(1+i)^n + PMT·((1+i)^n − 1)/i, for contributions at period end.
    const i = 0.05 / 12;
    const n = 120;
    const expected = 1000 * (1 + i) ** n + 100 * (((1 + i) ** n - 1) / i);
    close(result.final, expected, 1e-6);

    assert.equal(result.contributed, 1000 + 100 * 120);
    close(result.interest, result.final - result.contributed, 1e-9);
    assert.equal(result.years.length, 10);
});

test('contributing at the start is worth exactly one period of growth', () => {
    const base = { principal: 0, contribution: 500, annualRate: 0.06, years: 20 };
    const atEnd = compound(base).final;
    const atStart = compound({ ...base, contributeAtStart: true }).final;
    close(atStart, atEnd * (1 + 0.06 / 12), 1e-6);
    assert.ok(atStart > atEnd);
});

test('the yearly rows reconcile to the totals', () => {
    const result = compound({ principal: 5000, contribution: 250, annualRate: 0.07, years: 15, inflation: 0.02 });
    const contributedFromRows = result.years.reduce((sum, row) => sum + row.contributed, 0);
    const interestFromRows = result.years.reduce((sum, row) => sum + row.interest, 0);
    close(contributedFromRows + 5000, result.contributed, 1e-6);
    close(interestFromRows, result.interest, 1e-6);
    close(result.years.at(-1).end, result.final, 1e-9);

    // Each year picks up where the last left off.
    for (let i = 1; i < result.years.length; i++) close(result.years[i].start, result.years[i - 1].end, 1e-9);
});

test('inflation deflates the result without touching the nominal figure', () => {
    const nominal = compound({ principal: 10_000, annualRate: 0.06, years: 20 });
    const withInflation = compound({ principal: 10_000, annualRate: 0.06, years: 20, inflation: 0.025 });
    close(withInflation.final, nominal.final, 1e-9);
    close(withInflation.finalInTodaysMoney, nominal.final / 1.025 ** 20, 1e-6);
    assert.equal(nominal.finalInTodaysMoney, nominal.final, 'no inflation means no deflating');
});

test('contribution and compounding frequencies may differ', () => {
    // Monthly deposits into an account compounding daily.
    const result = compound({
        principal: 0,
        contribution: 100,
        contributionsPerYear: 12,
        annualRate: 0.04,
        years: 5,
        compoundsPerYear: 365,
    });
    const monthlyCompounded = compound({ principal: 0, contribution: 100, annualRate: 0.04, years: 5 });
    assert.ok(result.final > monthlyCompounded.final, 'daily compounding earns a little more');
    close(result.contributed, monthlyCompounded.contributed, 1e-9);
});

test('a partial final year is handled', () => {
    const result = compound({ principal: 1000, contribution: 100, annualRate: 0.06, years: 2.5 });
    assert.equal(result.years.length, 3);
    assert.equal(result.years.at(-1).contributed, 100 * 6, 'six months of contributions in the last year');
});

test('compound refuses impossible inputs', () => {
    assert.throws(() => compound({ principal: 100, annualRate: 0.05, years: -1 }), RangeError);
    assert.throws(() => compound({ principal: 100, annualRate: 0.05, years: 500 }), RangeError);
    assert.throws(() => compound({ principal: 100, annualRate: 0.05, years: 10, compoundsPerYear: 0 }), RangeError);
});

test('cagr is the steady rate that would have got there', () => {
    close(cagr(100, 200, 10), 2 ** 0.1 - 1, 1e-12);
    close(cagr(1000, 1000, 5), 0, 1e-12);
    assert.ok(cagr(1000, 500, 5) < 0, 'a loss is a negative rate');
    // Round trip through futureValue.
    close(futureValue({ presentValue: 100, annualRate: cagr(100, 337, 12), years: 12 }), 337, 1e-9);
    assert.throws(() => cagr(0, 200, 10), RangeError);
    assert.throws(() => cagr(100, 0, 10), RangeError);
});

test('rule of 72 is close, and yearsToDouble is right', () => {
    close(yearsToDouble(0.08, 1), Math.log(2) / Math.log(1.08), 1e-12);
    // The rule is a mental shortcut, good to a few months in its usual range.
    assert.ok(Math.abs(ruleOf72(0.08) - yearsToDouble(0.08, 1)) < 0.3);
    assert.ok(Math.abs(ruleOf72(0.02) - yearsToDouble(0.02, 1)) > 0.5, 'and drifts outside it');
    // Doubling really does double.
    close(futureValue({ presentValue: 100, annualRate: 0.08, years: yearsToDouble(0.08, 1) }), 200, 1e-9);
});

test('realRate uses Fisher, not subtraction', () => {
    // 7% against 3% is 3.883%, not 4%.
    close(realRate(0.07, 0.03), 1.07 / 1.03 - 1, 1e-12);
    assert.ok(realRate(0.07, 0.03) < 0.04);
    close(realRate(0.03, 0.03), 0, 1e-12);
    assert.ok(realRate(0.01, 0.04) < 0, 'losing to inflation is a negative real return');
    assert.throws(() => realRate(0.05, -1), RangeError);
});
