# Security policy

## What the surface actually is

This library takes numbers and returns numbers. It has no dependencies, reads
no files, makes no network calls, parses nothing untrusted and evaluates
nothing. That removes essentially the whole surface a library normally has.

What is left is worth being precise about, because it is not nothing:

- **A wrong number is the real risk here.** If this library misprices a loan or
  understates a tax bill, the damage is done in someone else's product, quietly,
  and no exception is thrown. That is the failure mode to report.
- **Unbounded work.** The schedule builders loop until a balance clears. They
  are capped, but a set of inputs that makes one run away or allocate without
  bound is worth reporting rather than working around.

## Reporting

For a wrong result, open a normal issue — it is a correctness bug, and the
faster it is public the faster everyone using it can check whether it affected
them. Include the inputs, the output, and a reference for what the answer
should be.

For anything you think should not be public first:

- GitHub's [private vulnerability reporting](https://github.com/tooltiki-com/tooltiki-financial/security/advisories/new), or
- **info@tooltiki.com**, with "security" in the subject

You will get an acknowledgement within three working days.

## Supported versions

The latest minor release. This library is small enough that the fix is to
upgrade.
