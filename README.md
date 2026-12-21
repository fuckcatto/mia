# MIA
**Missing in Action**

A browser-game preservation and distribution project. MIA records and packages
games whose developers permit redistribution, so authorized releases can be
preserved beyond the lifespan of their original host.

## Current milestone — starter collection

This is the first repository implementation. It has a local package registrar,
immutable release paths, SHA-256 integrity verification, generated catalogs,
a browser SDK, and a CI workflow. Two original MIA games populate the initial
collection: Circuit Relay (puzzle) and Orbit Courier (arcade). Both include
source, license, checksums and version-specific interaction tests. Signal Tiles
remains isolated as a unit-test fixture. External candidates are tracked
separately in [source review](docs/source-review.md).

## Quick start

Requires Node.js 24+. No npm dependencies are needed for the registry tooling.
Browser validation uses Playwright as a development dependency.

```sh
npm test
npm run verify
npm run demo
```

For real browser validation, run:

```sh
npm install
npx playwright install chromium
npm run test:browser
```

CI runs the same checks on desktop and mobile Chromium profiles, including
SDK links, game interaction, state changes, layout, and page errors. Each
release needs an explicit version-specific scenario before it passes CI.
The tests serve only catalog-listed pages and reject external requests; they
are compatibility tests, not a comprehensive security audit.

The demo writes an original, MIT-licensed HTML puzzle and a manifest to
`.demo/`. Open `.demo/packages/signal-tiles/0.1.0/game.html` in a browser
to play it locally. The demo's source and review URLs are non-resolving examples
because it is an internal test, never an external game listing.

## Register an authorized game

Review source code and the distribution rights for every included asset,
including fonts, images, audio and third-party libraries. Record the upstream
source, author, actual license, permission evidence and reviewer in a metadata
JSON file. Include the relevant upstream license notices. The metadata format
is illustrated in `tests/fixtures/metadata.json` (its URLs are test-only).

```sh
npm run register -- ./reviewed-game.json ./game.html ./LICENSE.txt
npm run verify
```

The initial format supports local, self-contained single HTML releases.
Registration checks metadata and file integrity, but does not establish
legal permission, verify runtime compatibility or audit game code.
Registrations must receive manual review and runtime testing before publishing.
No unauthorized redistribution, evasion of access controls or circumvention of
rights-holder removals is supported.

## Collections

- **Complete** — latest stable release of each approved game.
- **Select** — curated subset of Complete.

Old versions remain present in the release index. Each version has an immutable
package path, plus a separate license file and checksums of both.
The catalog is regenerated from release manifests rather than edited by hand.

## Developer integration

After hosting the generated catalog, packages and SDK on an approved web host,
publish the library root on a normal web origin. Load only reviewed builds.
Use a separate origin for game content in production; the starter serves files
as ordinary links and does not sandbox game code.

```html
<div id="games"></div>
<script type="module">
  import { mountMia } from "./sdk/index.js";
  await mountMia("#games", { catalogUrl: "./catalog/catalog.json", collection: "select" });
</script>
```

Or use `loadCollection()` for your own interface. Catalog paths are relative
to the hosting root. The current SDK is an unpublished ES module, not an npm
package. Branding and upstream credits remain visible in the list.

## Repository layout

```text
src/                  TypeScript registry, verifier, CLI
sdk/                  browser ES module
catalog/catalog.json  generated catalog
catalog/releases/     one manifest per approved version (created as needed)
packages/             immutable game versions (created as needed)
tests/                automated tests and original fixture
docs/                 architecture and brand decisions
.github/workflows/    verification on pushes and pull requests
```

## License

MIA's original code is MIT licensed. Third-party games and assets retain
their own licenses. The platform license never grants rights to other games.
