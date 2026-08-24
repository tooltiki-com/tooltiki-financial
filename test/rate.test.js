import test from 'node:test';
import assert from 'node:assert/strict';
import {
    apr,
    continuousEffectiveRate,
    effectiveAnnualRate,
    nominalAnnualRate,
    payment,
    rateFromPayment,
} from '../dist/esm/index.js';

const close = (actual, expected, tolerance = 1e-9) =>
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

test('effectiveAnnualRate is the number the marketing page is not quoting', () => {
    // 12% nominal compounded monthly earns 12.6825% over the year.
    close(effectiveAnnualRate(0.12, 12), 0.126825030131969, 1e-12);
    close(effectiveAnnualRate(0.05, 1), 0.05, 1e-12);
    close(effectiveAnnualRate(0.05, 365), 0.0512674964674, 1e-9);
    // More compounding is always worth more, and always by less each time.
    assert.ok(effectiveAnnualRate(0.1, 12) > effectiveAnnualRate(0.1, 4));
    assert.ok(effectiveAnnualRate(0.1, 365) < continuousEffectiveRate(0.1));
});

test('nominal and effective are exact inverses', () => {
    for (const rate of [0.001, 0.05, 0.12, 0.4]) {
        for (const perYear of [1, 2, 4, 12, 52, 365]) {
            close(nominalAnnualRate(effectiveAnnualRate(rate, perYear), perYear), rate, 1e-12);
        }
    }
});

test('rate conversions reject the impossible', () => {
    assert.throws(() => effectiveAnnualRate(0.05, 0), RangeError);
    assert.throws(() => nominalAnnualRate(-1, 12), RangeError);
    assert.throws(() => nominalAnnualRate(-2, 12), RangeError);
});

test('rateFromPayment recovers the rate that produced the payment', () => {
    for (const terms of [
        { principal: 200_000, annualRate: 0.065, periods: 360 },
        { principal: 15_000, annualRate: 0.089, periods: 48 },
        { principal: 800, annualRate: 0.3499, periods: 24 },
    ]) {
        const instalment = payment(terms);
        const recovered = rateFromPayment({ principal: terms.principal, payment: instalment, periods: terms.periods });
        assert.ok(recovered !== null);
        close(recovered, terms.annualRate, 1e-8);
    }
});

test('rateFromPayment says null when no rate could do that', () => {
    // Paying back less in total than was borrowed implies a negative rate,
    // which this does not search for — and answering anyway would be worse.
    assert.equal(rateFromPayment({ principal: 10_000, payment: 100, periods: 60 }), null);
    assert.equal(rateFromPayment({ principal: 10_000, payment: 10_000 / 60, periods: 60 }), null);
    assert.throws(() => rateFromPayment({ principal: 0, payment: 100, periods: 12 }), RangeError);
});

test('the dealer question', () => {
    // "350 a month for four years on 15,000" — what rate is that?
    const rate = rateFromPayment({ principal: 15_000, payment: 350, periods: 48 });
    // 16,800 paid back on 15,000 over four years, against an average balance
    // somewhat over half the loan — a little under 6%.
    assert.ok(rate > 0.05 && rate < 0.06, `got ${rate}`);
    close(payment({ principal: 15_000, annualRate: rate, periods: 48 }), 350, 1e-6);
});

test('with no fees, the APR is the interest rate', () => {
    const terms = { principal: 200_000, annualRate: 0.06, periods: 360 };
    close(apr(terms), 0.06, 1e-8);
    close(apr({ ...terms, fees: 0 }), 0.06, 1e-8);
});

test('fees are the whole reason APR exists', () => {
    const terms = { principal: 200_000, annualRate: 0.06, periods: 360 };
    const withFees = apr({ ...terms, fees: 4000 });
    assert.ok(withFees > 0.06, 'fees push the APR above the interest rate');
    assert.ok(withFees < 0.064, `${withFees} is implausibly far above the rate`);

    // More fees, higher APR — and a shorter term spreads them over less time,
    // so the same fee costs more in APR terms.
    assert.ok(apr({ ...terms, fees: 8000 }) > withFees);
    assert.ok(apr({ ...terms, periods: 60, fees: 4000 }) > withFees);
});

test('APR is refused when the fees swallow the loan', () => {
    assert.equal(apr({ principal: 1000, annualRate: 0.05, periods: 12, fees: 1000 }), null);
    assert.throws(() => apr({ principal: 1000, annualRate: 0.05, periods: 12, fees: -1 }), RangeError);
});
