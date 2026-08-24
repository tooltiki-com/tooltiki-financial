import test from 'node:test';
import assert from 'node:assert/strict';
import {
    allocate,
    formatMoney,
    fromMinorUnits,
    roundMoney,
    splitEvenly,
    sumsTo,
    toMinorUnits,
} from '../dist/esm/index.js';

test('roundMoney survives the binary fractions that defeat Math.round', () => {
    // The classic failures: these are stored as 1.00499999... and 2.67499999...,
    // so multiplying by 100 first rounds them down.
    assert.equal(Math.round(1.005 * 100) / 100, 1, 'the naive version really is wrong');
    assert.equal(roundMoney(1.005), 1.01);
    assert.equal(roundMoney(2.675), 2.68);
    assert.equal(roundMoney(1.0049), 1);
    assert.equal(roundMoney(0.615), 0.62);
});

test('roundMoney rounds half away from zero, symmetrically', () => {
    assert.equal(roundMoney(-1.005), -1.01);
    assert.equal(roundMoney(2.5, 0), 3);
    assert.equal(roundMoney(-2.5, 0), -3);
    assert.equal(roundMoney(0), 0);
    assert.equal(roundMoney(1234.5678, 3), 1234.568);
    assert.equal(roundMoney(1234.5678, 0), 1235);
});

test('roundMoney rejects nonsense', () => {
    assert.throws(() => roundMoney(NaN), RangeError);
    assert.throws(() => roundMoney(Infinity), RangeError);
    assert.throws(() => roundMoney(1.5, -1), RangeError);
    assert.throws(() => roundMoney(1.5, 2.5), RangeError);
});

test('minor units round-trip', () => {
    assert.equal(toMinorUnits(12.34), 1234);
    assert.equal(toMinorUnits(12.345), 1235);
    assert.equal(toMinorUnits(-0.01), -1);
    assert.equal(fromMinorUnits(1234), 12.34);
    assert.equal(fromMinorUnits(toMinorUnits(99.99)), 99.99);
});

test('allocate never loses or invents a cent', () => {
    assert.deepEqual(allocate(100, [1, 1, 1]), [33.34, 33.33, 33.33]);
    assert.deepEqual(allocate(0.05, [3, 7]), [0.02, 0.03]);
    assert.deepEqual(allocate(10, [1]), [10]);

    // The property that matters, across a range of awkward splits.
    for (const total of [100, 0.01, 0.05, 1234.56, 999.99, 7]) {
        for (const weights of [[1, 1, 1], [1, 2, 3], [5, 5], [1, 1, 1, 1, 1, 1, 1]]) {
            const parts = allocate(total, weights);
            assert.equal(parts.length, weights.length);
            assert.ok(sumsTo(parts, total), `${total} split ${weights} came to ${parts.reduce((a, b) => a + b, 0)}`);
        }
    }
});

test('allocate handles negatives and zero weights', () => {
    assert.ok(sumsTo(allocate(-100, [1, 1, 1]), -100));
    const withZero = allocate(100, [0, 1, 1]);
    assert.equal(withZero[0], 0);
    assert.ok(sumsTo(withZero, 100));
});

test('allocate is deterministic when shares tie', () => {
    // Both shares want the same half cent; the earlier index gets it, every time.
    for (let i = 0; i < 5; i++) assert.deepEqual(allocate(0.05, [1, 1]), [0.03, 0.02]);
});

test('allocate refuses inputs it cannot split', () => {
    assert.throws(() => allocate(100, []), RangeError);
    assert.throws(() => allocate(100, [0, 0]), RangeError);
    assert.throws(() => allocate(100, [1, -1]), RangeError);
    assert.throws(() => allocate(NaN, [1]), RangeError);
});

test('splitEvenly puts the odd cents on the first shares', () => {
    assert.deepEqual(splitEvenly(100, 3), [33.34, 33.33, 33.33]);
    assert.deepEqual(splitEvenly(10, 4), [2.5, 2.5, 2.5, 2.5]);
    assert.deepEqual(splitEvenly(0.03, 2), [0.02, 0.01]);
    assert.throws(() => splitEvenly(100, 0), RangeError);
    assert.throws(() => splitEvenly(100, 1.5), RangeError);
});

test('formatMoney goes through Intl', () => {
    assert.equal(formatMoney(1234.5, { currency: 'EUR', locale: 'en-IE' }), '€1,234.50');
    assert.equal(formatMoney(1234.5, { currency: 'USD', locale: 'en-US' }), '$1,234.50');
    assert.equal(formatMoney(1234.5, { locale: 'en-US' }), '1,234.50');
    assert.equal(formatMoney(1234.5, { locale: 'en-US', decimals: 0 }), '1,235');
    // Locale changes both the separator and where the symbol goes.
    assert.notEqual(
        formatMoney(1234.5, { currency: 'EUR', locale: 'nl-NL' }),
        formatMoney(1234.5, { currency: 'EUR', locale: 'en-IE' }),
    );
});
