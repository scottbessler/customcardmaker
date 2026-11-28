# TODO

Worked top to bottom, one pull request per item; a big item (2) is split into
one pull request per sub-item. An item is done when it is in
`main` with its tests; tick it and move on. `SPEC.md` is updated by the item
that changes behaviour, not here.

## Queue

- [x] **1. Image upload** — art on a card.
  - [x] Upload from the creator; downscaled in the browser before it is sent
  - [x] Stored on the volume under `DATA_PATH/art/`, row in `art`, owner-only
  - [x] Shown in the card's art box (preview, filmstrip)
  - [x] Remove art from a card
  - [x] Adjust crop position and zoom from the art editor (#26, #30)
  - [ ] Garbage-collect orphaned art files
  - [ ] Back up art files (see `STORAGE.md`)
- [x] **2. Official-looking cards** — mana icons and the rest of the frame.
  - [x] Mana / tap symbols from the Mana font (see licensing note)
  - [x] Real frame art per colour: borders, textured boxes, name/type plates
        (`/dev/frames` shows every frame; collector line and P/T box are placed as
        on a printed card)
  - [x] Rules text: reminder text in italics (R11), symbol sizing, line spacing
  - [x] Set symbol by rarity in the type line (the pip); collector footer layout
  - [x] Power/toughness box and layouts for planeswalkers, sagas, split cards
        and double-faced cards (items 12 and 14)
- [x] **3. Type line help** — dropdowns / typeahead for each part.
  - [x] Supertype, card type(s), and subtypes as separate parts
  - [x] Subtype typeahead filtered by the chosen card type
  - [x] Still editable as free text; round-trips with `type_line`
  - [x] Planeswalker loyalty field and supplemental types in suggestions (#25)
- [ ] **4. Import** — bring an existing set in, from MTG Nexus.
  - [x] **Cockatrice XML** (`cockatrice_carddatabase`), which MTG Nexus can
        export: parse sets and cards into a new set
  - [x] Nexus's pictures are whole cards: an option to use them as such, with our
        text laid over them (`art_is_card`)
  - [x] Map every field we have; keep what we cannot map and say so (a note on
        the preview and on the import)
  - [x] Preview what will be created before it is, and report what was skipped
        (a layout we cannot draw, a back with no front, a rarity we do not have,
        a card with no picture), and create nothing until it is confirmed
  - [ ] More requirements are expected once we have a real MTG Nexus export;
        see the note below
  - [ ] Maybe later: export *to* Cockatrice XML, so sets round-trip
- [x] **5. Bulk delete** — select several cards, delete them together.
- [x] **6. Bulk move** — move or copy selected cards to a new or different set.
  - [ ] Follow-ups: pick cards across several sets at once (the API already allows
        it); drag cards to reorder within a set
- [ ] **7. Export for proxy printing** — MakePlayingCards (MPC).
  - [ ] Render each card to a print-resolution PNG (and the card back)
  - [ ] Output MPC can take, or that
        [MPC Autofill](https://mpcfill.com/editor) can: use whichever is less
        work for the user; read both sites' current requirements first
  - [ ] Dimensions and bleed per MPC's own template, confirmed against it
  - [ ] Open question: render server-side or in the browser (the card is HTML/CSS,
        so the browser is where it is already drawn correctly)

- [x] **8. Public sets and a gallery** — publish a set; anyone can browse them.
  - [x] A set can be marked public (and taken private again, instantly)
  - [x] `/gallery`: every public set, newest first, with a sample card; and a
        read-only page per set, for anyone, signed in or not
  - [x] The art of a card in a public set is visible to everyone; no other art is
  - [x] Search by set name, code or maker (#29)
  - [ ] Follow-ups: copy a public set into your own account; pagination;
        a way to report a set (needed before this is open to people you don't know)
- [x] **9. Creative Commons art search** — find art without leaving the app.
  - [x] Search Openverse from the card editor and pick a result as the card's art
  - [x] Keep the credit with the art (artist, licence, source link) and fill the
        card's artist line from it; shown in the editor and on public pages
  - [x] Only fetch what was picked, and serve it from our own storage like an upload
  - [ ] Follow-ups: Openverse OAuth credentials for a higher quota (anonymous is
        low and shared, and I hit its limit while building this); search by
        category; drag directly on the crop preview to reposition an image
- [x] **10. Clean up rules text with OpenRouter** — suggest edits to match Oracle wording.
  - [x] A "Suggest cleanup" action on the rules text; the model's answer is shown as
        a before/after the user accepts or rejects, never applied silently
  - [x] Only the card's text is sent; the key stays on the server; a per-account rate limit
  - [x] Works without a key configured (the button is simply absent), and is tested
        against a fake OpenRouter so no test spends money

- [x] **11. Symbols still not quite vertically aligned** — found by eye, so measure
      *where*: the rules text, the mana cost in the name plate, the palette.
  - [x] Decide what "centred" means for a symbol beside mixed-case text (the middle of
        the capitals), check it at several sizes, and pin it with a measurement, not a
        screenshot: rules text, the plates, and now a palette key (`symbols.spec.ts`)
- [x] **12. Choose a frame / template, like MTG Nexus** — not only the one a card
      gets from its mana cost.
  - [x] A **frame colour** the author can set (or leave on Auto, from the cost):
        W U B R G, gold, artifact, land, colourless
  - [x] A **template**: a layout picked from thumbnails of the card being edited.
        One look so far: what were the modern, classic, borderless, full-art and
        Nexus looks are all `modern` now, laid out as a real card is (the art the
        top half, the text box the bottom third)
  - [x] Per card, with a default for the set; saved in the card document
  - [x] The `/frames` page makes no sense to a visitor: remove it from the app. Keep
        what it gave the tests (every frame rendered side by side) as a dev-only page
  - [x] Layouts: token, textless token, game marker, planeswalker (with loyalty), saga,
        battle (with defense), adventure, prepared, omen, split, fuse, aftermath, semi-split
        and landscape — MTG Nexus's list bar planeswalker, megawalker and old border. The
        two-halved ones draw the card's second face beside its own
  - [x] Transform / double-faced cards: a back face, Front/Back tabs and a Flip, linked on
        import by `<related>`
  - [ ] Still to do: over a scan, our plates are the card template's, so a printed plate's
        bevel can show at their edge (the old `nexus` template made them a little bigger to
        hide it); Nexus also draws a transform front with its own crown frame, which peeks
        above our plate. Measure both
  - [ ] Still to do: each layout's geometry is our own drawing in Nexus's arrangement — tune
        it against theirs where it matters

- [x] **13. Progress for a large import** — a real Nexus export is ~300 cards and one
      picture download each, which can take minutes; the import page shows nothing until
      it ends.
  - [x] Run the import in the background and report progress (cards read, pictures
        fetched of N, failures so far), as a job the page polls
  - [x] Show it on the import page with a bar, and let the person leave and come back
        (the job's id is kept, and a page that returns follows it again)
  - [x] Say at the end which pictures failed, so they can be retried
  - [x] A cap on how long one import may run (ten minutes), and one import at a time per
        account

- [ ] **14. Card features and templates** — design in `CARDTYPES.md`. A card has the base
      fields (name, type line, rules text, flavor, artist) plus **features** it turns on
      (cost, power_toughness, loyalty, defense); a template says which features it
      needs/excludes and places the fields; a card picks a template that can draw it.
  - [x] Stage 1 (DONE): the registry (`src/cardtype.rs`), the generic card (`src/card.rs`,
        flat JSON: `features` + the fields they allow, old documents read as the card they
        were), the form built from the features, the import turning on the right ones, a
        card's template checked against its features
  - [x] Stage 2: XML template format, renderer and layout ports
    - [x] XML format, `src/template.rs` loader/validator (closed element list, field and feature
          checks, 5 tests), files in `public/templates/`, embedded and sent to every card page
    - [x] renderer: `public/templates.js` (`allTemplates`, `resolveTemplate`), `card-face.js`
          draws a template with a body; planeswalker, saga and token are data now, their
          geometry removed from `04-cards.css` (only styling is left there)
    - [x] one standard layout, measured off a real card (the art the top half, the text box the
          bottom third): what were the modern, classic, borderless, full-art and Nexus looks are
          all `modern` now, and a scan is drawn over it like any card. Two things the format
          needed for that: a `<stat>` may leave out w/h (as big as its value, anchored by its
          bottom-right corner), and the box draws `flavor_text` when a template names it
    - [x] the footer stays in the stylesheet: its place is a look's, not a layout's, so a
          `<foot>` element would need the look/layout split reworked first
    - [x] the rest of MTG Nexus's layouts as templates (textless token, game marker, battle,
          adventure, prepared, omen, split, fuse, aftermath, semi-split, landscape): a part may
          say `face="half"` and draw the paired half in that place. Skips
          planeswalker, megawalker and old border, as asked
    - [x] Show power/toughness and loyalty together for creature planeswalkers (#24)
    - [x] delete what the above makes dead: the `.mtg-frame` grid, the `.lay-*` position group,
          and the per-look P/T overrides
  - [x] Card setup chooses Standard, Split, or Double-faced. Each face of a
        double-faced card can be Standard or Split (#36)
  - [ ] Later: flip layouts and custom templates per account (editor,
        per-account storage and validation on save)

## Untriaged Todos

- [ ] Accept unbraced single-character mana costs and use braces for multi-character
      symbols such as `{W/U}` and `{10}`
- [ ] custom set symbols (upload a monochrome svg)
- [x] AI background extension for full-card cropping (#35, #38)
- [ ] set settings / overview should get its own page, this can be where we see a gallery of all cards in the set
- [ ] editor doesnt need to show other cards in set
- [ ] dual faced cards should just show both faces next to eachother
- [ ] clean up edit-on-card (cant see cursor sometimes, clipping sometimes)
- [ ] mana and rules text has a pop-up for symbols when you type `{`
- [ ] flavor text is vertically bottom aligned (while rules is vertically top)
- [ ] supertype / type / subtype should be a single box with type-ahead and pills and the type-ahead options go to the right field of the 3. any ambiguity here?

## Notes

- **Licensing (item 2).** The Magic symbols are Wizards of the Coast's artwork.
  The *Mana* font (Andrew Gioia; font SIL OFL, CSS MIT) draws them and is what
  most fan tools use; the symbols themselves are not covered by its licence.
  The sets are for personal, non-commercial use, which is the footing the owner
  has taken from Wizards' proxies policy
  (https://magic.wizards.com/en/news/announcements/proxies-policy-and-communication-2016-01-14).
  Keep it that way: nothing here should sell or monetise cards. Frames are our
  own drawings in the same style, not scans.
- **Import (item 4).** Cockatrice's card database XML is a public format, so
  that part can be built without a sample. MTG Nexus quirks (how it writes
  custom sets, rarities, split/double-faced cards, art) will not be known until
  we have one real export; ask for one before finishing the item.
- **Proxy export (item 7).** Do not assume MPC's or MPC Autofill's required
  sizes, bleed, or file naming from memory; they change. Check them at build time.
- **CC art (item 9).** Prefer CC0 and CC BY; CC BY-SA needs the share-alike carried
  on, and NoDerivatives forbids the cropping a card does, so leave those out of the
  results. The sets are personal and non-commercial, but still keep the credit.
- **Rules-text cleanup (item 10).** Needs an `OPENROUTER_API_KEY` secret and a chosen
  model; the model's output is advice, so it is validated (length, no symbols
  invented) before it is even offered.
- **Selection (items 5 and 6)** share one multi-select mode in the filmstrip;
  build it once for 5 and 6 reuses it.

## Backlog from earlier

Earlier follow-ups and infrastructure.

- [x] Deploy workflow: GitHub Actions `flyctl deploy` on push to `main` (#9)
- [ ] Account: second passkey, and a recovery path
- [ ] Back up the database with Litestream (art backup is tracked in item 1)
- [ ] Sort cards by colour, curve or rarity (manual reorder is tracked in item 6)
- [ ] Export: printable PDF sheet, per-card PNG, set JSON
