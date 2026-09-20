import test from 'node:test';
import assert from 'node:assert/strict';
import {
    compound,
    drawdown,
    payment,
    principalFromPayment,
    requiredContribution,
    sustainableWithdrawal,
    timeToTarget,
} from '../dist/esm/index.js';

const close = (actual, expected, tolerance = 1e-6) =>
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

test('a required contribution fed back into compound lands on the target', () => {
    const cases = [
        { target: 50_000, principal: 2_000, annualRate: 0.05, years: 10 },
        { target: 1_000_000, annualRate: 0.07, years: 30, contributeAtStart: true },
        { target: 20_000, principal: 500, annualRate: 0.04, years: 5, contributionsPerYear: 26, compoundsPerYear: 365 },
        { target: 12_000, annualRate: 0, years: 4 },
        { target: 8_000, principal: 1_000, annualRate: 0.03, years: 2.5 },
    ];
    for (const input of cases) {
        const contribution = requiredContribution(input);
        assert.ok(contribution > 0);
        const { final } = compound({ principal: 0, ...input, contribution });
        close(final, input.target, 1e-6);
    }
});

test('no contribution is needed when growth alone gets there', () => {
    assert.equal(requiredContribution({ target: 1_500, principal: 1_000, annualRate: 0.05, years: 10 }), 0);
});

test('required contribution at zero rate is the shortfall split evenly', () => {
    close(requiredContribution({ target: 12_000, principal: 0, annualRate: 0, years: 4 }), 250, 1e-9);
});

test('time to target is the first period compound reaches it', () => {
    const cases = [
        { target: 50_000, principal: 2_000, contribution: 300, annualRate: 0.05 },
        { target: 10_000, contribution: 250, annualRate: 0.04, contributeAtStart: true },
        { target: 2_000, principal: 1_000, annualRate: 0.06 },
        { target: 30_000, principal: 100, contribution: 150, annualRate: 0.08, contributionsPerYear: 52, compoundsPerYear: 1 },
    ];
    for (const input of cases) {
        const result = timeToTarget(input);
        assert.ok(result, 'expected a result');
        const perYear = input.contributionsPerYear ?? 12;
        const at = (periods) => compound({ principal: 0, ...input, years: periods / perYear }).final;
        assert.ok(at(result.periods) >= input.target - 1e-6, 'target reached at the reported period');
        assert.ok(at(result.periods - 1) < input.target, 'and not one period sooner');
        close(result.years, result.periods / perYear, 1e-12);
    }
});

test('time to target: already there, zero rate, and never', () => {
    assert.deepEqual(timeToTarget({ target: 100, principal: 100, annualRate: 0.05 }), { periods: 0, years: 0 });
    assert.deepEqual(timeToTarget({ target: 1_200, contribution: 100, annualRate: 0 }), { periods: 12, years: 1 });
    assert.equal(timeToTarget({ target: 1_200, annualRate: 0 }), null);
    assert.equal(timeToTarget({ target: 1_200, principal: 1_000, annualRate: 0, contribution: -10 }), null);
    // A negative rate caps the balance at −c/r: 100 a month at −12% a year
    // converges on 10,000 and never reaches it.
    assert.equal(timeToTarget({ target: 10_000, contribution: 100, annualRate: -0.12 }), null);
    assert.ok(timeToTarget({ target: 9_000, contribution: 100, annualRate: -0.12 }));
    // Withdrawals outrunning growth.
    assert.equal(timeToTarget({ target: 5_000, principal: 1_000, contribution: -50, annualRate: 0.05 }), null);
});

test('drawdown at zero return is division, with a partial last withdrawal', () => {
    const result = drawdown({ balance: 10_500, withdrawal: 1_000, annualRate: 0 });
    assert.equal(result.perpetual, false);
    assert.equal(result.periods, 11);
    close(result.totalWithdrawn, 10_500, 1e-9);
    close(result.interestEarned, 0, 1e-9);
});

test('drawdown reconciles: everything withdrawn is the pot plus what it earned', () => {
    const input = { balance: 500_000, withdrawal: 3_000, annualRate: 0.04 };
    const result = drawdown(input);
    assert.equal(result.perpetual, false);

    // Walk it independently.
    const r = 0.04 / 12;
    let pot = input.balance;
    let months = 0;
    let earned = 0;
    while (pot > 0) {
        months++;
        const interest = pot * r;
        earned += interest;
        pot = pot + interest - Math.min(3_000, pot + interest);
    }
    assert.equal(result.periods, months);
    close(result.interestEarned, earned, 1e-4);
    close(result.totalWithdrawn, input.balance + earned, 1e-4);
    close(result.years, months / 12, 1e-12);
});

test('drawdown is perpetual exactly when growth covers the withdrawal', () => {
    // 500,000 at 6% earns 2,500 a month.
    assert.equal(drawdown({ balance: 500_000, withdrawal: 2_400, annualRate: 0.06 }).perpetual, true);
    assert.equal(drawdown({ balance: 500_000, withdrawal: 2_600, annualRate: 0.06 }).perpetual, false);
    // Indexing the same withdrawal to 3% inflation is what breaks it.
    assert.equal(drawdown({ balance: 500_000, withdrawal: 2_400, annualRate: 0.06, inflation: 0.03 }).perpetual, false);
    const forever = drawdown({ balance: 500_000, withdrawal: 1_000, annualRate: 0.06, inflation: 0.03 });
    assert.equal(forever.perpetual, true);
    assert.equal(forever.periods, Infinity);
});

test('an indexed withdrawal runs out sooner than a level one', () => {
    const level = drawdown({ balance: 400_000, withdrawal: 2_500, annualRate: 0.04 });
    const indexed = drawdown({ balance: 400_000, withdrawal: 2_500, annualRate: 0.04, inflation: 0.025 });
    assert.ok(indexed.periods < level.periods);
    const early = drawdown({ balance: 400_000, withdrawal: 2_500, annualRate: 0.04, withdrawAtStart: true });
    assert.ok(early.periods <= level.periods);
});

test('a sustainable withdrawal empties the pot in exactly the time asked for', () => {
    const cases = [
        { balance: 600_000, annualRate: 0.04, years: 30 },
        { balance: 600_000, annualRate: 0.04, years: 30, inflation: 0.025 },
        { balance: 250_000, annualRate: 0.05, years: 20, withdrawAtStart: true, inflation: 0.02 },
        { balance: 120_000, annualRate: 0, years: 10 },
        { balance: 300_000, annualRate: 0.03, years: 25, withdrawalsPerYear: 1, compoundsPerYear: 1, inflation: 0.03 },
    ];
    for (const input of cases) {
        const withdrawal = sustainableWithdrawal(input);
        const perYear = input.withdrawalsPerYear ?? 12;
        // A cent less lasts at least the term; a cent more falls short of it.
        const under = drawdown({ ...input, withdrawal: withdrawal * 0.9999 });
        const over = drawdown({ ...input, withdrawal: withdrawal * 1.0001 });
        assert.ok(under.periods >= input.years * perYear, `under: ${under.periods}`);
        assert.ok(over.periods <= input.years * perYear, `over: ${over.periods}`);
        assert.ok(under.periods - over.periods <= 2);
    }
});

test('a level sustainable withdrawal is the loan payment on the same numbers', () => {
    const withdrawal = sustainableWithdrawal({ balance: 300_000, annualRate: 0.05, years: 25 });
    close(withdrawal, payment({ principal: 300_000, annualRate: 0.05, periods: 300 }), 1e-8);
});

test('principalFromPayment inverts payment', () => {
    for (const terms of [
        { principal: 250_000, annualRate: 0.065, periods: 360 },
        { principal: 18_000, annualRate: 0.079, periods: 60 },
        { principal: 9_000, annualRate: 0, periods: 36 },
        { principal: 120_000, annualRate: 0.04, periods: 520, paymentsPerYear: 26 },
    ]) {
        const { principal, ...rest } = terms;
        close(principalFromPayment({ ...rest, payment: payment(terms) }), principal, 1e-6);
    }
    assert.throws(() => principalFromPayment({ payment: 0, annualRate: 0.05, periods: 12 }), RangeError);
});

test('bad input throws rather than answering', () => {
    assert.throws(() => requiredContribution({ target: 1_000, annualRate: 0.05, years: 0 }), RangeError);
    assert.throws(() => drawdown({ balance: 0, withdrawal: 100, annualRate: 0.05 }), RangeError);
    assert.throws(() => drawdown({ balance: 1_000, withdrawal: 100, annualRate: 0.05, inflation: -1 }), RangeError);
    assert.throws(() => sustainableWithdrawal({ balance: 1_000, annualRate: 0.05, years: 0.01 }), RangeError);
    assert.throws(() => timeToTarget({ target: Number.NaN, annualRate: 0.05 }), RangeError);
});
