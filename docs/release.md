# Release rules

These rules apply to every SpinXD Viewer release and are shared by maintainers.
The repo's own process in this file takes priority over personal memory or habit.
Packages are published under the `@telestolabs` npm organisation.

## Version and tag

- Tags use `vMAJOR.MINOR.PATCH`, with an optional `-beta.N` suffix.
- Keep the tag, both package versions and any browser bundle filename in agreement.
  For example `v0.1.0`, `0.1.0` and `spinxd-viewer-0.1.0.js`.
- Both packages release together at the same version. `@telestolabs/spinxd-viewer`
  depends on the matching `@telestolabs/spinxd-chart` version.
- Release prep is a separate change from feature work. Do not bump versions inside
  ordinary feature or fix commits.

## Release title and body

- Title patch releases `vX.Y.Z` and feature or major releases `vX.Y.Z - Short theme`.
- Start the body with a one to three sentence intro explaining what the release is
  and why it matters.
- Add a changes section using either `## Highlights` with three to six user-facing
  bullets, or feature-named `##` sections when the release has natural themes.
  Do not use both.
- Always include `**Full changelog:**` with a compare link. For a first release,
  link to the tag or the release pull request.
- Add only when relevant:
  - `## Upgrade notes` or `## Breaking changes` when users must act; say no
    migration is needed when true.
  - `## Requirements` or `## Install` for downloadable apps, plugins and
    self-hosted services; link the README instead of repeating it.
  - `## Notes` for scope, caveats and follow-ups.
  - `## Contributors` for outside contributions. Maintainers are not listed.
- Write for users first: impact before implementation detail.
- Keep it skimmable with short sections and bullets, not walls of prose.
- Do not add an AI attribution footer.
- Leave existing release titles alone; apply this format to new releases.

## Artifacts and checksums

Every tag release attaches these files under stable names:

- `telestolabs-spinxd-chart-<version>.tgz` from `npm pack`
- `telestolabs-spinxd-viewer-<version>.tgz` from `npm pack`
- `spinxd-viewer-<version>.js`, the standalone browser ESM bundle
- `SHA256SUMS` covering the attached artifacts

The draft release is reviewed for title, body, assets and checksums before it is
published. Prereleases are marked as prereleases, not as the latest release.

## Release workflow

1. Confirm `main` is green and the working tree is clean.
2. Finish release prep: version `0.1.0` (or the next version), licence, package
   metadata, docs and any release notes prepared for review.
3. Create and push the tag from the release commit:
   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```
4. The tag-triggered release workflow checks that the tag matches both package
   versions, runs the full checks, builds the browser bundle, packs both npm
   tarballs, writes `SHA256SUMS` and creates a draft GitHub release.
5. Review the draft: write or approve the hand-written release title and body,
   check the attached files and checksum, then publish it. Use the prerelease
   checkbox for `-beta.N` tags.

## npm publishing

Publish `@telestolabs/spinxd-chart` before `@telestolabs/spinxd-viewer`, because
the viewer depends on the chart version.

- First publish of a brand-new package: a maintainer publishes manually from a
  clean checkout of the tagged commit with their own npm login and 2FA:
  ```bash
  npm publish -w @telestolabs/spinxd-chart --access public
  npm publish -w @telestolabs/spinxd-viewer --access public
  ```
- Verify both versions with `npm view @telestolabs/spinxd-chart version` and
  `npm view @telestolabs/spinxd-viewer version`.
- After both packages exist, configure an npm Trusted Publisher for each package
  (GitHub Actions, repo `telestolabs/SpinXD-Viewer`) or use a scoped granular
  token stored as a repository secret. Prefer Trusted Publishing so CI publishes
  from the reviewed GitHub release without a long-lived token.
- Prereleases publish under the `next` dist-tag instead of `latest`.
- Both packages are public and scoped. Keep `"publishConfig": { "access": "public" }`
  in each package manifest so a scoped publish cannot accidentally request a paid
  private package.
- npm organisations are free for public packages; organisation members can be
  added to the `@telestolabs` org without sharing personal credentials. Never
  share npm passwords, tokens or one-time codes.

## Pre-release checklist

- [ ] Licence is `AGPL-3.0-or-later` across package manifests and docs
- [ ] Tag, package versions and release title agree
- [ ] Build, typecheck, lint, format check and unit tests pass
- [ ] Browser tests pass on Chromium, Firefox and WebKit
- [ ] `npm run test:pack` passes in fresh plain and Vite projects
- [ ] `npm pack` contents include `dist`, types, element entry and browser bundle
- [ ] Demo assets are original or CC0 with provenance recorded
- [ ] No personal paths, secrets or third-party game/chart content in the repo
- [ ] Draft GitHub release reviewed for title, body, assets and checksums
- [ ] npm packages published in order and verified
- [ ] GitHub release published (marked prerelease when applicable)
