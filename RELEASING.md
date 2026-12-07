# Releasing

This document is provisional. Release automation does not exist yet, and nothing has been published.

Releases will run through a manually dispatched GitHub Actions workflow with npm Trusted Publishing, so no npm token is stored. Publishing, tags, authentication, and trusted-publisher setup each require explicit maintainer authorization; this document does not grant it.

Before a release, check that the version in `package.json` and `package-lock.json` matches the Next heading in [the changelog](CHANGELOG.md), that `npm test` and `npm run lint` pass, and that `npm run package:check` passes against the exact archive to publish. After publishing, check the version on the npm registry and the matching release tag.
