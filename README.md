# Replysplice

**Offline Ethereum JSON-RPC batch inspector.** When a node returns a batch in a different order, Replysplice draws the actual request-to-reply wiring. It separates a valid RPC error from a missing reply and refuses to guess when an ID is ambiguous.

![Replysplice routing board showing six synthetic requests, five replies and four ID-matched paths](docs/desktop.png)

## Try the crossed batch

1. Download [index.html](./index.html) using GitHub’s **Download raw file**, or download and unpack the repository ZIP. Open the file in a browser. No build, account, endpoint or installation is required.
2. Select **eth_chainId**, request 01. Its numeric ID `7` matched **reply 03**, not reply 01. Select **eth_blockNumber** to see the separate string ID `"7"` match reply 01.
3. Choose **Needs attention**. Three entries remain: `net_version` has no reply in this capture, `eth_syncing` has a matched RPC error, and the reply with ID `"late"` has no request. The notification is not counted as missing.
4. Choose **Export report** for a JSON record of the pairings and diagnostics. For a replayable example, use **Save case** and reopen it with **Open case**.

## Inspect a local batch

Open **Edit capture** and paste the request array and reply array, keeping each in its observed order. Replies may be blank if none have arrived. Choose **Analyze batch**; a faulty edit leaves the previously analyzed case untouched. Examples also cover duplicate IDs and notification-only batches.

The board draws the first eight entries on each side. A port shows its exact, one-based peer index even when that peer is off the board. The searchable, paginated ledger includes **all** requests and every unpaired reply. **Changed position** counts pairs whose absolute slot changed; it is not an error or a timing measurement.

| Export | What it contains | What it is for |
| --- | --- | --- |
| **Report** | Typed IDs, request methods, peer indices, statuses and error codes. No params, result bodies or error messages. | Review an integration, compare a fixture, attach a routing explanation. |
| **Case** | Original request and response text with a local case name. | Reproduce an example without saving the source data separately. |

The standalone HTML makes **no network requests**. Nothing is sent, persisted automatically or executed as a call. Its inputs start with synthetic examples on each reload. Even a report includes IDs and methods, so inspect it before sharing. Use synthetic or redacted captures, not credentials.

## What counts as a pair?

- A unique request and unique response must have the **same ID type and value** and valid supported envelope shapes. Pairing by array index is never a fallback.
- Numeric IDs are compared from their original plain integer spellings, including integers bigger than JavaScript’s safe-number range. Quoted numbers are strings. Negative zero compares equal to zero.
- An omitted request ID is a **notification**. An explicit `null` is displayed but deliberately not paired because a response can use null for an unknown request. Duplicated typed IDs, unsupported numeric forms and invalid peers remain inspectable.
- A matched `error` is still a received reply. A `result` with the value `false`, `0`, `null` or an empty collection is a result.
- This is a bounded debugging tool, **not** a full protocol conformance suite. It accepts a single pair of captured arrays, at most 2,000 entries and 524,288 input characters per side, and 96 nested levels. It rejects duplicate object member names anywhere in either capture. It does not pair fractional or exponent-form IDs and accepts only plain safe integers for error codes. An empty captured-replies array means “none observed,” not a claim that transmitting an empty response batch conforms to the spec.
- Pairing proves correspondence in these inputs, not delivery order on the wire or correctness of an Ethereum result. No wallet, RPC connection, blockchain access, transaction submission or method-specific result validation is provided.

Protocol background: [JSON-RPC 2.0 specification, sections 4–6](https://www.jsonrpc.org/specification) and [Ethereum JSON-RPC API](https://ethereum.org/developers/docs/apis/json-rpc/).

## Compare two captures in a regression fixture (Node 18+)

Use **Save case** in the browser before and after a change. The CLI compares the two local files; it never sends an RPC request. Try the included synthetic comparison first:

```sh
node scripts/compare.cjs examples/crossed-batch.json examples/second-observation.json
```

Two requests change outcome (one missing reply and one RPC error become paired results), three move to different reply slots, and the previously unmatched reply is not in the second capture. Then compare your own saved cases:

```sh
node scripts/compare.cjs baseline.json current.json
node scripts/compare.cjs --json baseline.json current.json > comparison.json
node scripts/compare.cjs --check baseline.json current.json
node scripts/compare.cjs --check --check-order baseline.json current.json
```

The human-readable summary previews up to 50 changes; JSON contains the entire comparison. The comparator matches unique request IDs by the same exact typed identity as the browser (integer `7` is different from string `"7"`). It compares routing outcomes, error codes and peer positions. A reused ID with a different method is labeled separately, and duplicate or invalid request envelopes are not paired. Unkeyed requests (including notifications) and unpaired replies are counted by their visible diagnostic identity, without inferring individual correspondence.

This is a **routing-diagnostics comparison**, not a comparison of parameters, result bodies, error messages, timing, or correctness of RPC behavior. IDs and methods are included in its report; use synthetic/redacted cases and inspect exports before sharing. Case names and raw traffic are not included. Cases with unresolved, unsupported, invalid or ambiguous entries can produce incomplete comparisons even when their visible counts look identical.

| Exit code | Meaning |
| --- | --- |
| 0 | Comparison completed (default), or `--check` found no observed difference and no unresolved identity. |
| 1 | `--check` found a change in routing outcome, method, request presence or inventory. With `--check-order`, slot movement is also checked. |
| 2 | Invalid arguments or unreadable/invalid case. |
| 3 | `--check` found no observed difference, but invalid/ambiguous/unresolved entries prevent a complete comparison. |

A known missing reply or matching RPC error may remain unchanged; exit 0 does not mean the original batch is healthy. A nonzero check is not evidence of a protocol violation: legitimate changes also appear as differences. Legal reordering alone is not a check failure unless `--check-order` is set. The program accepts only saved Replysplice case v1 files, not report files or raw RPC JSON.

## Share a replayable routing fixture (Node 18+)

A saved case includes the original traffic. A report omits payloads but cannot be reopened as a case. To reproduce a **routing problem** without copying the source identifiers or payloads, generate a synthetic case in a new local directory:

```sh
node scripts/fixture.cjs --out shared-case examples/crossed-batch.json
```

Open `shared-case/case.json` with **Open case** in the existing browser workbench. In the crossed example it still shows four pairs, three changed slots, one notification and three entries needing attention. Request 01 (integer `1`) still connects to reply 03; request 02 (string `"1"`) still connects to reply 01.

To preserve identity **between two observations**, generate both together:

```sh
node scripts/fixture.cjs --out shared-pair examples/crossed-batch.json examples/second-observation.json
node scripts/compare.cjs --check shared-pair/baseline.json shared-pair/current.json
```

The example check returns 1: the two changed outcomes, three moved slots and changed unpaired-reply inventory are still visible. Do not generate two unrelated single fixtures and then compare them: each invocation starts a new alias vocabulary. Node applications can use `require("./src/fixture.cjs").makeFixtures(caseText[, currentText])`; it returns one or two plain v1 case objects.

**Kept:** request and reply order, typed identity equality, numeric/string lookalike relationships, method equality, error-code equality, peer slots, and routing status (including unresolved, invalid and ambiguous entries). Both inputs share aliases in pair mode. Before writing a fixture, Replysplice parses it again and compares every row's type, aliased identity, method, error code, status, index and peer with the original diagnostic model.

**Replaced or omitted:** source names, original IDs, methods and error codes, params, results, error messages/data, extra properties, invalid-envelope details and formatting. It rebuilds envelopes from routing facts; it never takes payload values and edits them in place. Exact magnitudes, spelling (including large numeric IDs), result shape, validation reason, method semantics, timing and wire behavior are **not** preserved. Synthetic values may coincidentally match an original value. Output is **not anonymization**: batch shape, counts, reuse patterns, ordering, errors and cross-capture relationships are visible. Inspect fixtures before sharing; do not use them to reproduce parsing, payload or provider-specific behavior.

Inputs are bounded regular UTF-8 saved case files; the existing reconciler's limits apply. The local CLI creates a **new** directory and will not overwrite an existing path. It writes only `case.json`, or `baseline.json` and `current.json`. Input/usage/write failures return 2. Invalid input creates no directory; a filesystem failure after directory creation can leave partial files. No network request, alias key, persistent mapping, runtime dependency or external service is involved.

## Develop and verify

Node 18+ builds the standalone page without dependencies:

```sh
npm run build
npm test
npm run check:build
```

`src/core.js` contains the transport-independent reconciler; `src/example.js` contains the synthetic Ethereum capture; the HTML shell, styles and UI controller live alongside them. The build also writes [the sample case](examples/crossed-batch.json). See [verification and browser-test instructions](docs/QA.md) and the [release notes](CHANGELOG.md).

[View the narrow-screen rendering](docs/mobile.png).
