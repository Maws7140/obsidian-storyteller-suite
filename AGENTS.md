# Storyteller Suite

Read [the release runbook](.github/release-runbook.md) before preparing a release, changing version files, or reconciling branches. Do not publish or tag unless Sam explicitly asks.

- Start from current `origin/master`. Review every candidate fix against shipped **source and behavior**. Squash merges make ancestry and ahead/behind counts unreliable for deciding whether a fix shipped.
- `npm run check:release` is required on Node 22 after a clean lockfile install. It runs the type-aware Obsidian source and metadata checks, the published CSS rules, and regression probes, with zero lint errors **and** warnings. Use `node scripts/check-obsidian-review.mjs` for source-only feedback or `npm run lint:obsidian:css` for CSS. Keep TypeScript aligned with the lint plugin so the API-floor rule can resolve symbols. No inline rule overrides, baselines, or reduced rule severity to make findings disappear. A passing local gate does not replace hosted review.
- Preserve existing security fixes, user notes, and the declared minimum Obsidian version. Feature-detect new APIs and test the older path. If a change writes or migrates user notes, cover ownership and repeat-start behavior before release.
- When handing off, record the base, candidate commit SHAs, which fixes shipped earlier, exact gate results, and what remains unverified. Do not leave the only copy of a fix on a scratch branch.
