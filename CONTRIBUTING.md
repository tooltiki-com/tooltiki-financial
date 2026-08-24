# Contributing

Thanks for looking. This is a small library with a deliberately narrow job, so
the most useful contributions tend to be small and specific.

## The most valuable bug report

A number that is wrong, with a reference you can point at. Excel, a lender's
published schedule, a regulator's worked example, a textbook — anything that
settles what the right answer is independently of this library's opinion.

Please include:

- the call, with all its inputs
- what came back
- what it should be, and the source that says so

## Getting set up

```bash
npm install
npm test          # builds, then runs the suite against the built output
npm run typecheck
npm run build
```

Tests run against `dist`, not `src`. That is on purpose: it means the suite
exercises the artifact that actually gets published, including both the ESM
and CommonJS entry points, rather than a version of the code only the type
checker has ever seen.

## How the tests are written

Two kinds, and the second is the important one.

**Reference tests** pin an authoritative figure: Excel's `PMT` and `XIRR`
worked examples, the standard 30-year amortisation number.

**Property tests** assert a relationship that has to hold whatever the inputs:
the payment stream discounts back to exactly the principal, `grossUp` inverts
`progressiveTax`, `npv` at the computed `irr` is zero, allocated parts sum to
the total. These catch far more than a magic number, and they cannot quietly
encode a mistake in the expectation — which is exactly how two bugs got into
this library and back out again during the first day of its existence.

Prefer a property. Reach for a hardcoded figure only when you have a source for
it, and say in a comment where it came from.

## Scope

The library computes. It has no I/O, no dependencies, no notion of a
transaction and no opinion about how you store money. That boundary is why it
runs unchanged in a browser, a worker and an edge function, and it is not going
to move.

**It ships no jurisdiction-specific rates** — no tax bands, no contribution
ceilings, no CPI series. Those expire. `progressiveTax` and `cappedRate` take
them as arguments so they can live somewhere that gets updated. A pull request
adding a country's tax table for a given year will be declined, kindly.

Inside that boundary, welcome additions include:

- **repayment structures** this does not model — balloon payments, offset
  accounts, a rate that changes partway through a term
- **more solvers** — MIRR, modified duration, a proper bond price
- **depreciation** — straight line, reducing balance, sum of years
- edge cases in the ones that exist, especially where a rounding convention
  differs between jurisdictions

## House style

- **Every rate is a decimal fraction.** 6.5% is `0.065`. Anything that takes a
  percentage instead has to say so loudly and be named for it.
- **A function that cannot answer returns `null`,** it does not guess. `irr` on
  a cash flow with no sign change has no answer; saying so is the feature.
- **Validate inputs and throw `RangeError`,** rather than returning `NaN` for
  someone to discover three screens later.
- **Comments explain why, not what.** If a line looks odd and is right anyway,
  say what would go wrong without it.
- Four-space indent — `.editorconfig` has the rest.

## Releasing

Maintainers only. Bump the version, update `CHANGELOG.md`, tag `vX.Y.Z` and
push the tag; the release workflow publishes to npm with provenance.
