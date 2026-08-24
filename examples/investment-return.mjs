/**
 * What did this investment actually return, and what is it worth in real money.
 *
 *     node examples/investment-return.mjs
 *
 * Uses XIRR rather than IRR because the contributions were not on a schedule —
 * which, for anything real, they never are.
 */
import { formatMoney, purchasingPower, realRate, xirr } from 'tooltiki-financial';

const money = (value) => formatMoney(value, { currency: 'EUR', locale: 'en-IE' });
const percent = (rate) => `${(rate * 100).toFixed(2)}%`;

// Negative is money in, positive is money out. The final row is what the
// holding is worth today, treated as if it were sold.
const flows = [
    { amount: -10_000, date: '2019-03-14' },
    { amount: -2_500, date: '2020-06-01' },
    { amount: -2_500, date: '2021-06-01' },
    { amount: 900, date: '2022-11-20' }, // a dividend
    { amount: -1_000, date: '2023-02-08' },
    { amount: 24_800, date: '2026-08-24' }, // value today
];

const nominal = xirr(flows);
if (nominal === null) {
    console.log('No rate of return: these flows never change sign.');
    process.exit(0);
}

const invested = flows.filter((f) => f.amount < 0).reduce((sum, f) => sum + -f.amount, 0);
const returned = flows.filter((f) => f.amount > 0).reduce((sum, f) => sum + f.amount, 0);
const years = (new Date('2026-08-24') - new Date('2019-03-14')) / 86_400_000 / 365;

console.log(`Invested   ${money(invested)} across ${flows.filter((f) => f.amount < 0).length} payments`);
console.log(`Worth      ${money(returned)} today, ${years.toFixed(1)} years later\n`);

console.log(`Money-weighted return   ${percent(nominal)} a year`);

// The number people should actually judge it by: 3% inflation eats a third of
// a 7% return over a decade, and subtracting the two understates the damage.
const real = realRate(nominal, 0.03);
console.log(`After 3% inflation      ${percent(real)} a year`);
console.log(`\n${money(returned)} today buys what ${money(purchasingPower(returned, 0.03, years))} bought in 2019.`);

// A simple total-return figure ignores when the money went in, and on a
// drip-fed portfolio it flatters the result badly.
const naive = (returned - invested) / invested;
console.log(`\nA plain "total return" would read ${percent(naive)},`);
console.log('which ignores that most of the money was only invested for part of the time.');
