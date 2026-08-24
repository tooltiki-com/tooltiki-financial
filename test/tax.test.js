import test from 'node:test';
import assert from 'node:assert/strict';
import { cappedRate, grossUp, progressiveTax, validateBrackets } from '../dist/esm/index.js';

const close = (actual, expected, tolerance = 1e-9) =>
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

// A synthetic table. Real ones belong in whatever holds your data that expires.
const BRACKETS = [
    { upTo: 10_000, rate: 0.1 },
    { upTo: 40_000, rate: 0.2 },
    { upTo: null, rate: 0.4 },
];

test('only the slice inside each band is taxed at that band’s rate', () => {
    const result = progressiveTax(50_000, BRACKETS);
    // 10,000 at 10% + 30,000 at 20% + 10,000 at 40%.
    close(result.tax, 1000 + 6000 + 4000);
    close(result.marginalRate, 0.4);
    close(result.effectiveRate, 11_000 / 50_000);
    close(result.net, 39_000);
    assert.ok(result.effectiveRate < result.marginalRate, 'the effective rate is always the lower one');
});

test('the per-band breakdown is what makes a result explainable', () => {
    const { bands } = progressiveTax(50_000, BRACKETS);
    assert.equal(bands.length, 3);
    assert.deepEqual(
        bands.map((band) => [band.from, band.to, band.taxable, band.tax]),
        [
            [0, 10_000, 10_000, 1000],
            [10_000, 40_000, 30_000, 6000],
            [40_000, null, 10_000, 4000],
        ],
    );
    close(
        bands.reduce((sum, band) => sum + band.tax, 0),
        11_000,
    );
});

test('income inside the first band, and none at all', () => {
    const low = progressiveTax(5000, BRACKETS);
    close(low.tax, 500);
    close(low.marginalRate, 0.1);
    assert.equal(low.bands.length, 1, 'bands above the income are not reported');

    const none = progressiveTax(0, BRACKETS);
    close(none.tax, 0);
    close(none.effectiveRate, 0, 0);
    close(progressiveTax(-5000, BRACKETS).tax, 0, 0);
});

test('exactly on a boundary does not tip into the next band', () => {
    close(progressiveTax(10_000, BRACKETS).tax, 1000);
    close(progressiveTax(10_000, BRACKETS).marginalRate, 0.1);
    close(progressiveTax(10_001, BRACKETS).marginalRate, 0.2);
});

test('crossing a band never raises the tax on the income below it', () => {
    // The thing everyone believes about "moving into a higher bracket".
    for (const income of [9999, 10_000, 10_001, 39_999, 40_000, 40_001]) {
        const here = progressiveTax(income, BRACKETS);
        const justUnder = progressiveTax(income - 1, BRACKETS);
        assert.ok(here.net >= justUnder.net, `earning 1 more left you worse off at ${income}`);
    }
});

test('validateBrackets catches the tables that would silently mislead', () => {
    assert.deepEqual(validateBrackets(BRACKETS), []);
    assert.ok(validateBrackets([]).length > 0);
    // Unbounded band not last.
    assert.ok(validateBrackets([{ upTo: null, rate: 0.1 }, { upTo: 100, rate: 0.2 }]).length > 0);
    // Out of order.
    assert.ok(validateBrackets([{ upTo: 100, rate: 0.1 }, { upTo: 50, rate: 0.2 }, { upTo: null, rate: 0.3 }]).length > 0);
    // No top band, so income above the last bound would go untaxed.
    assert.ok(validateBrackets([{ upTo: 100, rate: 0.1 }]).length > 0);
    // A rate given as a percentage rather than a fraction — the classic slip.
    assert.ok(validateBrackets([{ upTo: null, rate: 20 }]).length > 0);
});

test('grossUp is the exact reverse of progressiveTax', () => {
    for (const gross of [5000, 10_000, 25_000, 40_000, 50_000, 250_000]) {
        const net = progressiveTax(gross, BRACKETS).net;
        close(grossUp(net, BRACKETS), gross, 1e-6);
    }
    assert.equal(grossUp(0, BRACKETS), 0);
    assert.equal(grossUp(-100, BRACKETS), -100);
});

test('cappedRate is a flat charge between an allowance and a ceiling', () => {
    close(cappedRate(100_000, 0.062, { ceiling: 168_600 }), 6200);
    close(cappedRate(200_000, 0.062, { ceiling: 168_600 }), 168_600 * 0.062);
    close(cappedRate(50_000, 0.02, { allowance: 12_570 }), (50_000 - 12_570) * 0.02);
    close(cappedRate(10_000, 0.02, { allowance: 12_570 }), 0, 0);
    close(cappedRate(100_000, 0.0145), 1450);
});

test('progressiveTax refuses an empty table', () => {
    assert.throws(() => progressiveTax(1000, []), RangeError);
    assert.throws(() => progressiveTax(NaN, BRACKETS), RangeError);
});
