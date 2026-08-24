import test from 'node:test';
import assert from 'node:assert/strict';
import { annuityPayment, irr, npv, paybackPeriod, xirr, xnpv } from '../dist/esm/index.js';

const close = (actual, expected, tolerance = 1e-6) =>
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

test('npv discounts from period one, leaving the first flow alone', () => {
    assert.equal(npv(0.1, [100]), 100);
    close(npv(0.1, [-100, 110]), 0);
    close(npv(0.1, [0, 100]), 100 / 1.1);
    close(npv(0, [-100, 50, 50]), 0);
});

test('npv refuses a rate that would divide by zero', () => {
    assert.throws(() => npv(-1, [-100, 50]), RangeError);
    assert.throws(() => npv(0.1, []), RangeError);
});

test('irr is the rate that zeroes the npv', () => {
    for (const flows of [
        [-1000, 500, 500, 500],
        [-50_000, 12_000, 15_000, 18_000, 21_000],
        [-1, 0, 0, 0, 4],
    ]) {
        const rate = irr(flows);
        assert.ok(rate !== null, `no irr for ${flows}`);
        close(npv(rate, flows), 0, 1e-6);
    }
    // [-1, 0, 0, 0, 4] quadruples over four periods: exactly 2^(1/2) - 1.
    close(irr([-1, 0, 0, 0, 4]), Math.SQRT2 - 1, 1e-9);
});

test('irr says null rather than guessing', () => {
    // No sign change means no rate makes the present value zero.
    assert.equal(irr([100, 200, 300]), null);
    assert.equal(irr([-100, -200]), null);
    assert.equal(irr([-100]), null);
    assert.equal(irr([]), null);
});

test('xnpv and xirr work on real dates', () => {
    // Microsoft's own XIRR worked example.
    const flows = [
        { amount: -10_000, date: '2008-01-01' },
        { amount: 2750, date: '2008-03-01' },
        { amount: 4250, date: '2008-10-30' },
        { amount: 3250, date: '2009-02-15' },
        { amount: 2750, date: '2009-04-01' },
    ];
    const rate = xirr(flows);
    close(rate, 0.373362535, 1e-6);
    close(xnpv(rate, flows), 0, 1e-6);
});

test('xirr accepts Date objects and timestamps as well as strings', () => {
    const asStrings = [
        { amount: -1000, date: '2020-01-01' },
        { amount: 1100, date: '2021-01-01' },
    ];
    const asDates = asStrings.map((flow) => ({ ...flow, date: new Date(flow.date) }));
    const asNumbers = asStrings.map((flow) => ({ ...flow, date: new Date(flow.date).getTime() }));
    close(xirr(asDates), xirr(asStrings), 1e-12);
    close(xirr(asNumbers), xirr(asStrings), 1e-12);

    // A 10% gain over 366 days on a 365-day basis is a shade under 10%.
    close(xirr(asStrings), 1.1 ** (365 / 366) - 1, 1e-6);
});

test('xirr does not care what order the flows arrive in', () => {
    const flows = [
        { amount: 600, date: '2022-06-01' },
        { amount: -1000, date: '2022-01-01' },
        { amount: 600, date: '2023-01-01' },
    ];
    const shuffled = [flows[1], flows[2], flows[0]];
    close(xirr(flows), xirr(shuffled), 1e-12);
});

test('an unreadable date is an error, not a silent NaN', () => {
    assert.throws(() => xnpv(0.1, [{ amount: -1, date: 'not a date' }]), RangeError);
});

test('paybackPeriod interpolates inside the period it happens in', () => {
    // 100 out, 40 back a period: whole at period 2, half of period 3.
    const result = paybackPeriod([-100, 40, 40, 40]);
    close(result.periods, 2.5, 1e-9);
    assert.equal(result.neverRecovered, false);

    assert.equal(paybackPeriod([-100, 100]).periods, 1);
    assert.equal(paybackPeriod([-100, 10, 10]).neverRecovered, true);
    assert.equal(paybackPeriod([-100, 10, 10]).periods, Number.POSITIVE_INFINITY);
});

test('annuityPayment, ordinary and due', () => {
    // Same maths as a loan payment: 100,000 at 0.5% a period over 120.
    close(annuityPayment({ presentValue: 100_000, rate: 0.005, periods: 120 }), 1110.205, 0.001);
    // Paying at the start of each period is worth one period of discounting.
    const ordinary = annuityPayment({ presentValue: 100_000, rate: 0.005, periods: 120 });
    const due = annuityPayment({ presentValue: 100_000, rate: 0.005, periods: 120, due: true });
    close(due, ordinary / 1.005, 1e-9);
    assert.equal(annuityPayment({ presentValue: 1200, rate: 0, periods: 12 }), 100);
});
