import test from 'node:test';
import assert from 'node:assert/strict';
import {
    adjustByIndex,
    futurePrice,
    inflationRate,
    purchasingPower,
    yearsToHalveValue,
} from '../dist/esm/index.js';

const close = (actual, expected, tolerance = 1e-9) =>
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

test('adjustByIndex converts between two points on a series', () => {
    const result = adjustByIndex(100, 100, 134.2, 20);
    close(result.value, 134.2, 1e-9);
    close(result.change, 0.342, 1e-9);
    close(result.perUnit, 1.342, 1e-9);
    close(result.annualRate, 1.342 ** (1 / 20) - 1, 1e-12);
    assert.equal(result.years, 20);
});

test('only the ratio matters, so the base year does not', () => {
    // The same two points, rebased. Rebasing an index must not change the answer.
    const a = adjustByIndex(500, 100, 150, 10);
    const b = adjustByIndex(500, 200, 300, 10);
    close(a.value, b.value, 1e-9);
    close(a.annualRate, b.annualRate, 1e-12);
});

test('deflation runs backwards through the same function', () => {
    const result = adjustByIndex(100, 120, 100);
    close(result.value, 100 * (100 / 120), 1e-9);
    assert.ok(result.change < 0);
});

test('no span means no annual rate to report', () => {
    assert.equal(adjustByIndex(100, 100, 150).annualRate, 0);
    assert.equal(adjustByIndex(100, 100, 150, 0).annualRate, 0);
});

test('adjustByIndex refuses an index that cannot be one', () => {
    assert.throws(() => adjustByIndex(100, 0, 150), RangeError);
    assert.throws(() => adjustByIndex(100, 100, -1), RangeError);
    assert.throws(() => adjustByIndex(NaN, 100, 150), RangeError);
});

test('inflationRate is the compound rate between two index values', () => {
    close(inflationRate(100, 200, 10), 2 ** 0.1 - 1, 1e-12);
    close(inflationRate(100, 100, 5), 0, 1e-12);
    assert.ok(inflationRate(120, 100, 5) < 0);
    assert.throws(() => inflationRate(100, 150, 0), RangeError);
});

test('futurePrice and purchasingPower are two sides of one sum', () => {
    close(futurePrice(100, 0.03, 20), 100 * 1.03 ** 20, 1e-9);
    close(purchasingPower(100, 0.03, 20), 100 / 1.03 ** 20, 1e-9);
    close(futurePrice(purchasingPower(100, 0.03, 20), 0.03, 20), 100, 1e-9);

    // The figure worth putting in front of someone: at 3%, twenty years takes
    // nearly half of what a fixed sum will buy.
    assert.ok(purchasingPower(100, 0.03, 20) < 56);
    assert.throws(() => purchasingPower(100, -1, 10), RangeError);
});

test('yearsToHalveValue', () => {
    close(yearsToHalveValue(0.03), Math.log(2) / Math.log(1.03), 1e-12);
    close(purchasingPower(100, 0.03, yearsToHalveValue(0.03)), 50, 1e-9);
    assert.ok(yearsToHalveValue(0.02) > yearsToHalveValue(0.1), 'slower inflation takes longer');
    assert.throws(() => yearsToHalveValue(0), RangeError);
});
