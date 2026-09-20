# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[semantic versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.0] — 2026-09-20

The questions that run the other way from `compound` and `payment`: not "what
does this become?" but "what gets me there, and how long does it last?".

### Added

- **`requiredContribution`** — the regular contribution that reaches a target
  balance in a given time. It uses the same period rate as `compound`, so the
  answer fed back into `compound` lands on the target, not near it. Returns 0
  when the principal gets there by growth alone.
- **`timeToTarget`** — periods and years until a balance reaches a target, in
  closed form. Returns `null` when it never does, including the case a loop
  would spin on: a negative rate eroding the balance towards a ceiling below
  the target.
- **`drawdown`** — how long a pot lasts under regular withdrawals, level or
  rising with inflation, with the final partial withdrawal counted and the
  totals reconciling to the pot plus what it earned. A pot that outlives any
  horizon is reported as `perpetual`, decided from the first period.
- **`sustainableWithdrawal`** — the first withdrawal that empties a pot in
  exactly a given time; the present value of a growing annuity, solved for the
  payment.
- **`principalFromPayment`** — the loan a payment supports; `payment` inverted.
- All four savings functions were checked against `compound` and against each
  other over 20,000 randomised inputs before release.

## [0.1.2] — 2026-08-25

A bug found by fuzzing the schedule invariant, which silently returned a
schedule that repaid nothing. It now has a regression test.

### Fixed

- **`amortise` could return a schedule that never repaid the loan.** A long term
  at a high rate repays a fraction of a cent of principal in its early periods;
  rounded to the nearest cent that is zero, so the balance never moved and the
  schedule ran to its cap having repaid nothing — with a `totalInterest` and
  `totalPaid` that meant nothing. A 40-year loan of 1,000 at 30% hit it.
  - The instalment is now rounded **up** to the currency unit, which is what a
    lender charges and what guarantees every period takes something off the debt.
  - Where even that cannot amortise the loan — the rounded interest and the
    rounded-up instalment landing on the same unit — `amortise` now throws a
    `RangeError` naming the balance left, instead of returning rows whose totals
    are meaningless. `{ decimals: null }` has no such limit.
  - Verified against 20,000 randomised loans across realistic rate, term and
    frequency ranges: every one clears to zero and reconciles to the principal.

## [0.1.1] — 2026-08-25

### Changed

- `homepage` now points at <https://tooltiki.com/en/open-source>, which is
  where the libraries are actually explained, rather than back at the README
  npm is already displaying. The repository and issue links are unchanged.

## [0.1.0] — 2026-08-24

First release.

### Added

- **Loans** — `payment`, `amortise`, `remainingBalance`, `totalInterest`,
  `interestOnlyPayment`, `payoffPeriods`.
  - `amortise` returns the schedule row by row with a running interest and
    principal total, models an extra payment from any period, and reports what
    that extra saved. Rows are rounded as they are written, the way a lender's
    ledger does, so the schedule reconciles to the totals instead of drifting.
    The final instalment clears the balance rather than being a full payment.
  - `linearSchedule` models straight-line repayment — a Dutch *lineaire
    hypotheek*, a German *Tilgungsdarlehen* — where the principal slice is
    constant and the instalment falls.
- **Rates** — `effectiveAnnualRate`, `nominalAnnualRate`,
  `continuousEffectiveRate`, `rateFromPayment`, `apr`.
  - `apr` measures the payment stream against the principal *minus* fees, which
    is what separates an APR from an interest rate.
  - `rateFromPayment` solves by bisection and returns `null` when no rate could
    produce that payment.
- **Cash flows** — `npv`, `irr`, `xnpv`, `xirr`, `paybackPeriod`,
  `annuityPayment`. `irr` and `xirr` return `null` on a cash flow that never
  changes sign rather than inventing a rate. `paybackPeriod` interpolates
  within the period recovery happens in.
- **Growth** — `compound` with contributions at either end of the period and
  independent contribution and compounding frequencies, `futureValue`,
  `presentValue`, `cagr`, `realRate` (Fisher, not subtraction), `ruleOf72`,
  `yearsToDouble`.
- **Tax** — `progressiveTax` with the per-band breakdown, `grossUp` as its
  exact inverse, `cappedRate`, and `validateBrackets` to catch an unsorted
  table, a gap, a missing top band, or a rate given as `20` instead of `0.2`.
  No rates are bundled: brackets are data.
- **Money** — `roundMoney` (half away from zero, immune to the binary-fraction
  cases that defeat `Math.round`), `allocate` and `splitEvenly` (parts always
  sum to the total), `toMinorUnits`, `fromMinorUnits`, `sumsTo`, `formatMoney`
  through `Intl`.
- **Inflation** — `adjustByIndex` from published index values, `inflationRate`,
  `futurePrice`, `purchasingPower`, `yearsToHalveValue`.

[Unreleased]: https://github.com/tooltiki-com/tooltiki-financial/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/tooltiki-com/tooltiki-financial/compare/v0.1.2...v0.2.0
[0.1.2]: https://github.com/tooltiki-com/tooltiki-financial/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/tooltiki-com/tooltiki-financial/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/tooltiki-com/tooltiki-financial/releases/tag/v0.1.0
