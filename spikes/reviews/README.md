# Reviews spike (throwaway)

`highlights.mjs` turns a Business Profile v4 `reviews.list` response into cockpit highlights (5 stars with text, last 30 days, newest first by createTime, first name only). `sample-v4.json` is synthetic, in the documented shape, with invented names.

    node highlights.mjs sample-v4.json --now=2026-12-07T12:00:00Z          # 5 stars
    node highlights.mjs sample-v4.json --now=2026-12-07T12:00:00Z --min=4  # 4-5 stars

No credentials, no network. Findings live in `docs/streams/reviews.md`.
