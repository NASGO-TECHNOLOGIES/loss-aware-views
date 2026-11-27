# loss-aware-views · Graph core with loss-aware views

> **Work in progress.** Author: Norbert Schöning. License: Apache-2.0.

A small JavaScript core without dependencies (ES modules, browser and Node). It splits a source event into a finite set of **fibers** according to a named profile. From these it builds a typed graph, a slot register, a possibility space and a small, traceably chosen **frontier**. It projects the state into **six views**. Every view carries a **loss receipt**: whatever it leaves out is counted and reported alongside. A view never replaces the source.

## Properties

- **Pure and deterministic:** no clock, no randomness. The same input gives the same output; identifiers are derived from SHA-256.
- **No dependencies:** no network, no storage, no third-party library. SHA-256 is implemented in the package (`src/sha256_sync.js`).
- **Interprets nothing:** cuts are made at named keys, not by meaning (`semantic_inference_performed=false`).
- **Hold codes:** the core refuses events that carry authority or external effects, unknown view profiles, missing fields and missing payload keys.
- **Six views:** state tree, slot landscape, conversation thread, comic panels, timeline, grouping map. Each has a loss footer.

## What it is not

- **No language processing.** Mapping language onto objects and relations is not included.
- **No service, no model integration, no finished product.**
- **No measurement.** The core delivers traceable decompositions and views on which measurements can build.
- The module `src/engine2_native_hypergraph.mjs` (native hypergraph with hyperedges and loss statement) is included because the runtime imports it. The example does not call it; the runtime graph in the example has nodes and edges, but no hyperedges (0 hyperedges).

## Try it

```
node check.mjs
```

This needs Node 22 or newer. Nothing is installed and nothing is loaded from the network. The script checks the checksums, the decomposition of the example, the six views and their renderers (against a small DOM stand-in), and the hold codes. At the end it prints "nothing missing" or the list of failures.

## Layout

| Path | Content |
|---|---|
| `src/engine2_kernel.mjs` | Core: validation of the source event, split into fibers, frontier selection, hold codes |
| `src/engine2_runtime.mjs` | Runtime: graph, slot register, possibility space, projection into six views |
| `src/engine2_native_hypergraph.mjs` | Native hypergraph with loss statement (not used by the example) |
| `src/document_chain.js` | Chain from a structured document to the six views |
| `src/loss_footer.js` | Loss footer carried by every view |
| `src/sha256_sync.js` | Synchronous SHA-256 without dependencies |
| `src/renderers/*.js` | The six renderers (DOM) |
| `example/turn.js` | **Invented** conversation turn with six steps; no real content |
| `check.mjs` | Check script |
| `SHA256SUMS` | Checksums of the 12 files in `src/` |

The files in `src/` come from the development state of September 2026. Two things have changed since then. First, two views (theory holon map, book tree) were taken out, together with their renderers and their branches in the kernel, the runtime and the document chain; requesting them yields the hold code `HOLD_ENGINE2_VIEW_PROFILE_NOT_IMPLEMENTED`. Second, for publication the package was translated from German into English: comments, user-visible strings, identifiers, CSS class names, data attributes and file names. The program logic is otherwise unchanged. The checksums of the current state are in `SHA256SUMS`.

## Internal marks in the code

`src/` still contains marks from the project in which the code was written:

- `sxa.` before schema identifiers: abbreviation of that project.
- `D4` and `NOT_REACHED` in hold codes: a stage the core must never reach, i.e. no authority and no external effect.
- `account_id` in the source binding of the native hypergraph: a numeric field of the source binding, not an account.
- `Engine 2`, `ENGINE2`: former working name.
- Comments in `src/document_chain.js` refer to an external corpus-building tool that is not included here; the corpus shape it is expected to deliver is described in those comments.

## Origin

Idea, concept and direction: Norbert Schöning. The code was written in 2026 in interaction with AI tools (Claude Code and Codex), including the English translation. It is verified by the check script and the checksums.

## License

Apache License 2.0, see `LICENSE` and `NOTICE`.
