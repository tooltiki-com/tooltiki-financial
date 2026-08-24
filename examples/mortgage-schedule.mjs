/**
 * Compare an annuity mortgage against a linear one, and against paying extra.
 *
 *     node examples/mortgage-schedule.mjs 250000 5.5 30
 *
 * Three ways to repay the same loan, side by side. The interesting column is
 * the last one: what each choice costs in total.
 */
import { amortise, formatMoney, fromPercent, linearSchedule, payment } from 'tooltiki-financial';

const money = (value) => formatMoney(value, { currency: 'EUR', locale: 'en-IE' }).padStart(14);

const principal = Number(process.argv[2] ?? 250_000);
const ratePercent = Number(process.argv[3] ?? 5.5);
const years = Number(process.argv[4] ?? 30);

// The input arrives as a percentage because that is how people say it; the
// library wants a fraction. This conversion is the only place it happens.
const terms = { principal, annualRate: fromPercent(ratePercent), periods: years * 12 };

const annuity = amortise(terms);
const linear = linearSchedule(terms);
const extra = amortise(terms, { extraPayment: 250 });

console.log(`${money(principal)} at ${ratePercent}% over ${years} years\n`);
console.log('                    first payment   last payment   total interest      total paid');
for (const [label, result] of [
    ['Annuity', annuity],
    ['Linear', linear],
    ['Annuity +250/mo', extra],
]) {
    console.log(
        label.padEnd(18) +
            money(result.rows[0].payment) +
            money(result.rows[result.rows.length - 1].payment) +
            money(result.totalInterest) +
            money(result.totalPaid),
    );
}

// A tiny final instalment on the annuity is not a rounding bug — it is the
// schedule clearing whatever is left rather than charging a full payment.
console.log('\n(the last annuity instalment is small because it only clears the remaining balance)');

console.log(`\nPaying 250 extra clears it ${extra.periodsSaved} months early`);
console.log(`and saves ${money(extra.interestSaved).trim()} in interest.`);

// The crossover is the month the payment starts repaying more debt than it
// does interest. On a long mortgage it arrives much later than people expect.
const crossover = annuity.rows.find((row) => row.principal > row.interest);
if (crossover) {
    const year = Math.ceil(crossover.period / 12);
    console.log(`\nPrincipal first exceeds interest at payment ${crossover.period} (year ${year}).`);
}

console.log(`Interest is ${((annuity.totalInterest / principal) * 100).toFixed(0)}% of the amount borrowed.`);
console.log(`Payment: ${money(payment(terms)).trim()} a month.`);
