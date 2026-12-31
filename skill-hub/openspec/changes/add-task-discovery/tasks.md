## 1. CLI pilot

- [x] Add opt-in task normalization and evidence to human and JSON output.
- [x] Verify keyword compatibility, registry routing, empty inputs and multilingual requests.
- [x] Compare the top three, no-result count and latency with the same isolated skills. Include a private negative control.

## 2. Web discovery (development build)

- [x] Add one Web search field with automatic routing, exact-coordinate priority and a keywords-only override. Preserve market filters and URLs.
- [x] Gate semantic retrieval separately from lexical reranking and test independent paraphrase recall.
- [x] Verify timeout messaging, provider disclosure and zero semantic calls when disabled.
- [x] Show the published version’s optional metadata.example and compatibility text as author declarations.
- [ ] Measure a held-out set of real tasks across spaces, revoked memberships, additional locales and offline environments before changing defaults.
