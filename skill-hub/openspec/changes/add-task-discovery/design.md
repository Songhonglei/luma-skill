# Task discovery design

The CLI pilot segments short Chinese and English requests locally, removes request framing, deduplicates terms and submits one ordinary search. The server's keyword engine combines up to eight terms. Reject empty or longer term lists instead of silently browsing the entire catalog or dropping requirements.

Only the registry decides which skills are visible and installable. Keep result order, coordinates and versions. Explain literal term overlap with the returned slug and summary. An index-only match carries no claim about compatibility or execution. Send no second request on authentication failure.

Task mode sends the selected terms to the configured registry. Do not put credentials or confidential inputs in descriptions. No external model is required. The Web client keeps the original text in the URL. Its server uses Jieba, while CLI segmentation stays local with ICU. Compare both against the same multilingual tasks. Keep manual keyword search available.

## Web search behavior

Use one input with automatic routing. Recognize coordinates and exact names first. For a description, retain lexical results and add semantic candidates only when that capability is enabled. Short phrases can describe tasks too. Do not route on character count alone. Keep a keywords-only override, the current filters and the original input when switching.

The existing hashing service reranks lexical candidates. The CLI pilot extracts terms and uses the existing search API. Neither establishes semantic recall. Gate the new capability separately from the legacy reranking setting. Preserve the behavior of `--task` so upgrading a client cannot silently send a raw description to a model provider.

Apply identical visibility, source, publication and installation constraints to both retrieval paths before ranking and counting. Combine eligible results, deduplicate by skill and version and prioritize exact coordinates. Cite only authorized published content as evidence. Disable external inference by default. Before enabling it, disclose the provider, data scope and cost responsibility.

When semantic retrieval times out, keep the keyword result and indicate the fallback. Never broaden permissions, change identity or retry anonymously. Evaluate held-out paraphrases with no shared meaningful terms separately from keyword cleanup. Track top-three hits, zero-result rate, latency and unrelated-query false positives. Any unauthorized result is a release blocker.

## Initial implementation limits

The Web client sends mode=auto or mode=keyword. Missing mode retains the legacy API. Full coordinates narrow the search to one skill. An exact eligible name avoids query inference. Automatic mode expands whole keywords with configured aliases and can use a separate, operator-enabled embedding service for task descriptions. A keyword override disables expansion, framing removal and query inference.

Only published, downloadable public titles and summaries enter the optional process-local index. Space-only items use the lexical path. A scheduled refresh covers up to 10,000 latest public version IDs per server. Queries filter eligible versions before scoring. The database rechecks the current version ID, visibility, space, source and labels when merging and counting. Rank lexical and vector overlaps once. Score at most 50 semantic candidates above the configured floor and within 0.05 of the best score. Missing, saturated, malformed or timed-out inference falls back to local lexical retrieval. Full catalog coverage and enterprise quality have not been established.

Cards display optional author-provided metadata.example and compatibility for the same published version. Do not infer installation or execution from a declaration. The CLI pilot does not send a model request.
