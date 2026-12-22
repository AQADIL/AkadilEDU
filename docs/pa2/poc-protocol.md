# PoC protocol

## Question

Can a retry of the same server-graded attempt be accepted without increasing the count, while linked channels contribute to the same learner and conflicting event IDs are rejected?

## Setup and input

Use Node.js 24 or later, the synthetic fixture in `research/pa2/fixture.mjs`, and the unmodified Sana planner from the portfolio snapshot. The fixture contains two linked identities for learner A and an unlinked Web identity for learner B. The adapter supplies trusted identities and graded outcomes. No real credentials or learner records are used.

## Method and acceptance

Run the nine automated cases in `event-ledger.test.mjs`. Require 9/9 passes, one stored attempt after an identical retry, rejection of conflicting IDs and no cross-learner records in the isolation case. Run the demo and inspect the plan's observed answer count and topic order. The protocol tests the ledger contract in one process; it cannot establish database transaction behaviour or production authentication.

An exploratory run preceded this recorded protocol. The recorded run below is a reproducibility check of the frozen cases, not an independent experiment.

## HTTP extension

A later extension tests a synthetic HTTP path on localhost. It starts the fixture service on an ephemeral port, sends one Web attempt twice and one Telegram attempt, and reads the same two-attempt plan through both channel tokens. It also checks learner isolation, invalid tokens and a conflicting event ID. This test was added after the initial protocol and is recorded as an extension, not as a prospectively frozen experiment. The synthetic tokens and answer key are test fixtures; they do not establish production authentication or grading.

## SQLite extension

The file-backed adapter was added after the initial protocol. Run the suite to check that an event survives closing and reopening the database, that a second connection detects duplicate and conflicting writes, and that the HTTP plan remains available after a service restart. These checks use synthetic identities and sequential writes. They do not measure concurrent load or production authentication.
