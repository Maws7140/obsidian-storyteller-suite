# Storyteller Suite

Read [the release runbook](.github/release-runbook.md) before preparing a release, changing version files, or reconciling branches. Do not publish or tag unless Sam explicitly asks.

- Start from current `origin/master`. Review every candidate fix against shipped **source and behavior**. Squash merges make ancestry and ahead/behind counts unreliable for deciding whether a fix shipped.
- `npm run check:release` is required on Node 22 after a clean lockfile install. It runs Obsidian source/metadata lint and the published CSS scanner rules, both with zero errors **and** warnings. For CSS-only changes, run `npm run lint:obsidian:css` while editing. No inline rule overrides, baselines, or reduced rule severity to make findings disappear. A passing local gate does not replace hosted review.
- Preserve existing security fixes, user notes, and the declared minimum Obsidian version. Feature-detect new APIs and test the older path. If a change writes or migrates user notes, cover ownership and repeat-start behavior before release.
- When handing off, record the base, candidate commit SHAs, which fixes shipped earlier, exact gate results, and what remains unverified. Do not leave the only copy of a fix on a scratch branch.
