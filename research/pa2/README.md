# Assignment 2 proof of concept

This isolated prototype checks idempotent recording of graded attempts from linked Web and Telegram identities. It feeds the existing Sana planner with synthetic attempts. It does not deploy a service or verify real accounts.

## Run

Use Node.js 24 or later. No dependencies or network access are needed for this PoC.

```sh
node --test research/pa2/*.test.mjs
node research/pa2/demo.mjs
```

Run from the root of the evidence package or the repository after copying `research/pa2` into the matching location. The bundled Sana modules in this package are unmodified snapshots from commit `7b25f1b063bb83c7c035fb63f67ffcbf38cc57cf`. In the application repository, use the existing modules instead of replacing them.

## Trust boundary

The fixture supplies already authenticated identities, server-graded outcomes and stable server-issued event IDs. A production adapter must verify credentials, resolve active links, grade answers server-side and issue IDs before calling the ledger. The in-memory ledger is single-process and loses state on restart. It cannot establish production security, persistence or cross-instance atomicity.

## Expected behaviour

The demo submits a wrong Web answer twice and a correct Telegram answer once. The retry is marked duplicate, two attempts reach Sana, and Fractions appears before Functions. The demo runs the rule-based planner without a model service. No student data is included.

The automated suite also starts an HTTP fixture service on a local ephemeral port. It exercises both channel routes and Sana planning with synthetic tokens and a synthetic answer key. This is the initial HTTP workflow, not a deployed Web or Telegram integration.

The SQLite extension uses Node's built-in `node:sqlite` module. Its tests create temporary database files and remove them after the run. The HTTP restart test reads persisted attempts through the fixture service. Use Node.js 24 for the recorded run.
