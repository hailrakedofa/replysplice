# Changelog

## 1.2.0

- Build replayable, synthetic v1 cases from local routing facts, without copying source method names, ID values, error codes, parameters or reply bodies.
- Generate baseline/current fixtures together using shared aliases so reordering, outcome transitions and method/code changes survive comparison.
- Reparse and verify every emitted row before writing; refuse to overwrite an existing output path. Earlier browser, compare CLI and v1 file formats remain unchanged.

## 1.1.0

- Compare two saved local captures from the command line, with exact typed-ID routing differences, independent slot movement, method reuse, and undetermined identities.
- Produce a payload-minimized JSON comparison, human-readable diagnostics, and opt-in check exit codes suitable for regression fixtures.
- Preserve the existing standalone browser artifact and case/report v1 formats unchanged.

## 1.0.0

- Reconcile an offline Ethereum JSON-RPC batch by exact typed ID instead of response order.
- Inspect a visual routing board and a full, filterable issue ledger, including missing/orphaned replies, duplicates, malformed entries, notifications and matched RPC errors.
- Export payload-minimized routing reports or preserve both original input texts in replayable local cases.
- Ship a standalone HTML artifact, three synthetic demonstrations, source, deterministic unit checks and real browser regression tests.
