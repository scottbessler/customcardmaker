# Working in this repo

Rust (axum) backend in `src/`, vanilla-JS PWA frontend in `public/`, Playwright
e2e in `tests/e2e/`. `SPEC.md` is the source of truth for what the app does;
`STORAGE.md` says how data is kept. This repo deliberately follows the same stack
and principles as [two-seven](https://github.com/scottbessler/two-seven): when
in doubt about how something should be done, look at how it is done there.

## Setup

```sh
./scripts/setup.sh
```

Idempotent: enables the repo git hooks, installs JS deps, resolves a Chromium
for Playwright, and warms the Rust build. `SKIP_BUILD=1` skips the slow build,
`SKIP_BROWSERS=1` skips browser setup. Claude Code web sessions run this
automatically via `.claude/hooks/session-start.sh`.

Toolchain: Rust 1.90+ (edition 2024), bun 1.3.13, node 22 — see `.mise.toml`.

## Commands

| Task | Command |
| --- | --- |
| Rust tests | `cargo test --locked` |
| Rust lint | `cargo fmt --check && cargo clippy --locked --all-targets --all-features` |
| JS lint | `bun run lint` (`bun run lint:fix` to autofix) |
| e2e | `bun run test:e2e` |
| Run server | `cargo run` (:8080), or `./dev.sh` to restart on file change |
| Everything CI runs | `mise run check` |

## Principles

- **No build step.** The frontend is native ES modules served from `public/`,
  with Preact + htm vendored in `public/vendor/`. Pages are a server-rendered
  shell (`src/render.rs`) plus one island per page. Shared modules are listed
  in the import map in `render.rs` so a release versions them too.
- **One source for each rule.** What a card has (its fields, and which are required) is the
  base fields plus the features it turns on, in `src/cardtype.rs`, and the editor's form, the
  validation and the import all read that one list (`CARDTYPES.md`). Card validation lives in `src/card.rs`; what a
  mana cost *means* (colours, frame) lives in `public/frame.js`, pure and
  DOM-free, so the editor and every other view agree.
- **Documents stay documents.** A card is one JSON blob in one row; columns exist
  only for what is ordered or joined on. Every card field is optional on read (a
  missing one is empty, and a document with no `features` is read as the card it was) so
  the shape can grow without a migration.
- **Schema changes are appended to `MIGRATIONS` in `src/db.rs`.** A migration
  that has shipped is never edited.
- **Tokens, not literals.** Every colour is defined in `public/css/01-tokens.css`;
  `tests/frontend_assets.rs` fails on a raw colour anywhere else. `04-cards.css`
  is the one file exempt from the UI type scale: card faces size everything in
  `cqw`, a fraction of the card's own width.
- **Assert, don't snapshot.** Tests state what must be true (a box sits inside the
  card, nothing scrolls sideways); none records numbers to diff.

## Notes

- `warnings = "deny"` and `clippy::all = "deny"` are set in `Cargo.toml`; a
  warning fails the build, so fix rather than `#[allow]`.
- Accounts are passkey-only (`src/auth.rs`, ported from two-seven). Passkeys
  can't be driven headlessly, so `PASSKEY_DISABLED=1` makes registering and
  signing in work by username alone; `dev.sh`, the Playwright web server and the
  Claude session-start hook all set it. **Never set it in production.** In
  production set `SESSION_SECRET` (64+ bytes) so sessions survive a restart, and
  `RP_ID` / `RP_ORIGIN` to the site's host and origin or passkeys will refuse to
  register.
- Every set belongs to one account. Store methods take the owner and filter on
  it, so someone else's set answers exactly like one that does not exist (404);
  keep it that way for any new query. The one exception is the public gallery
  (`SetStore::gallery`, `public_set`, and the art rule in `ArtStore::read`): they
  show only what is marked public, and never the owner's login name.
- e2e tests sign in with `registerUser` from `tests/e2e/session.ts`; both
  projects share one server and database, so every name must be unique.
- There is no snapshot testing: assert what must be true (a box is inside the card, nothing
  scrolls sideways) rather than recording numbers to diff.
- The `chromium-mobile` project emulates an iPhone 15/16 Pro, safe-area insets
  included. Keep geometry tolerances tight.
- Card frames are generated, not pictures: each colour's frame is a grey-scale material (noise in an SVG
  filter, the `--tex-*` properties in `04-cards.css`) blended into its colour tokens, and the plates, rim and
  power/toughness plate are CSS. Nothing in `public/` is a copy of someone else's frame artwork; keep it that way.
- Set symbols are four CSS shapes, an icon from the library in `public/set-icons/` (game-icons.net, CC BY 3.0:
  `SET-ICONS-LICENSE.md`; `scripts/set_icons.py` builds it, and `src/sets.rs` reads its `index.json` for the
  ids a set may choose), or the set's own uploaded SVG. Keep the credit in the picker if the library changes.
- Mana and tap symbols come from the vendored Mana font
  (`public/vendor/mana-v1-18-0.*`, licence notes in `MANA-LICENSE.md`). Its CSS
  is vendored as-is, so it is exempt from the raw-colour check. `SYMBOL_KEYS` in
  `public/frame.js` is the list of symbols we claim; an e2e test checks each
  against the font. To update the font, follow `MANA-LICENSE.md`.
- Creative Commons art comes from Openverse, only through `src/openverse.rs`. It
  reads `OPENVERSE_URL` (default `https://api.openverse.org`); the e2e suite points
  it at `tests/e2e/fake-openverse.mjs`, which `playwright.config.ts` starts, and
  the Rust tests use a fake on a local port, so nothing in CI calls the real
  service. The server contacts only that host, never a URL from a result.
- `public/type-data.js` (the lists the type line suggests from) is generated:
  `python3 scripts/fetch_types.py` refreshes it from Scryfall's public catalogs.
  Commit the diff; the app never calls Scryfall.
- e2e fixtures that a test measures should be deterministic in width: a random-length name
  or username wraps on a phone some of the time and shifts every box below it. Use a short
  fixed name where geometry is asserted.
- The UI font is Bitter, vendored as variable woff2 subsets in
  `public/vendor/bitter-v42-*.woff2`. The version lives in the filename because
  the `@font-face` src sits in static CSS that `asset()` never rewrites — to
  update the face, drop in new files under a new version and change
  `01-tokens.css` and the preload in `src/render.rs` together.
