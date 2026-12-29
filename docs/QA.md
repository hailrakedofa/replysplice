# Verification

### 1.2 replayable synthetic routing fixtures

Run `npm test` for the 27 previous test groups and 9 fixture groups. The latter exercise the real CLI, v1 file loading, before/after checks, refusal to overwrite a directory, malformed input and output minimization. The independent seeded oracle checks 240 distinct capture pairs and global alias equivalence; a 2,000-row reverse permutation checks that the entire routing board survives, not just its first page.

On Linux x64 with Node 24.24.0, 36/36 passed and `npm run check:build` confirmed the previous standalone HTML and original sample are byte-identical. Additional release checks covered 2,100 combinations of envelope/ID shapes and 40 comparisons with the 1.1 CLI: exit status, stdout and stderr remained identical across all four exit codes. All examples were synthetic. The new CLI has no runtime dependencies; no provider or production capture is necessary. Browser UI interaction, native Windows/macOS, other Node versions and any claim of anonymity are **not** part of this verification.

### 1.1 command-line comparison

Node 24.24.0: 27 passing test groups (16 original core groups and 11 new comparison groups). The latter include 720 independent reply permutations, a 2,000-request reverse permutation, exact integer lexemes beyond 2^53, method reuse, missing/result/error transitions, unsupported identities, duplicate request/reply handling, counted unkeyed requests and unpaired replies, payload minimization, and actual CLI subprocess exit codes (including the shipped sample comparison).

```sh
npm test
npm run check:build
node scripts/compare.cjs examples/crossed-batch.json examples/second-observation.json
```

The standalone browser HTML, core reconciler, original demo and v1 case/report formats have not changed. The byte-for-byte build check passed. The prior browser checks listed below were not rerun for this CLI-only change: a usable Chromium binary was not installed in the test environment. Native Windows/macOS and other Node versions were not rechecked.

### 1.0 standalone browser release

The following checks were recorded for the single-file release. No wallet, production endpoint or real user capture was used.

| Layer | Result |
| --- | --- |
| Core | 16 passing Node test groups. Includes all 720 permutations of six typed IDs, 240 deterministic mixed/duplicate batches compared with a separate matching oracle, and a 2,000-entry reverse permutation. |
| Compiled artifact | Both `index.html` and the example JSON were regenerated and compared byte-for-byte with their checked-in versions. |
| Browser | 106 checks in Chromium 158.0.8127.0, via Playwright 1.62.0. The product was opened from `file://` in an offline browser context. No HTTP(S) or WebSocket requests were observed in the main test context and no page exceptions were recorded. |
| Layout and controls | 22 viewport widths from 320 through 1,600 CSS px; keyboard-open/cancel, modal focus containment, port selection/focus return, ledger filters/search, large-batch pagination and a separate touch-emulated session. |
| Accessibility smoke test | axe-core 4.10.3 reported zero WCAG 2 A/AA and 2.1 A/AA rule violations in four contexts: the wide board, wide editor, narrow board and narrow editor. Automated checks are not an accessibility certification. |
| Files | Read the actually downloaded report and case, imported the case again, rejected an imported report, and verified an invalid edit did not replace the last analysis. |
| Screenshots | [Desktop](desktop.png), 1280 × 960; [mobile](mobile.png), 375 × 812. Both are actual Chromium screenshots of the built-in synthetic example, not concept art. |

## Reproduce

```sh
npm run build
npm test
npm run check:build

# In a Python virtual environment; these are development tools, not runtime dependencies.
python -m pip install playwright==1.62.0
python -m playwright install chromium
python tests/browser.py
```

To use a different installed Chromium, set `CHROMIUM_PATH` to its executable. To run the four axe checks, point `AXE_PATH` at a local copy of axe-core 4.10.3's `axe.min.js`. Otherwise those optional checks are skipped and the runner reports fewer checks. Set `SCREENSHOTS=1` to refresh the two PNG files. The browser test prints its own browser version, assertion count and enabled accessibility contexts.

### Specific regressions

- Numeric `7` versus string `"7"`, integer IDs beyond 2^53, escaped property names, signed zero, empty-string IDs and prototype-like string values.
- Missing, repeated, unknown, unpaired null and unsupported IDs. Omitted-ID notifications never become missing replies.
- Simultaneous `result` and `error`, malformed errors, wrong JSON-RPC version, bad params and duplicate JSON member names are never represented as clean successes.
- Markup-like IDs/methods are rendered as literal text, report payloads exclude params/results/messages, and case import round-trips the original input text.
- Paths terminate only on a visible confirmed peer. Selecting a ledger entry whose reply is offscreen still identifies the exact one-based reply index.

### Not verified

Firefox, Safari, assistive hardware, a real handset and a physical screen reader were not tested. No live provider was used. The tool does not inspect Ethereum result semantics or prove a provider generated an authentic capture.
