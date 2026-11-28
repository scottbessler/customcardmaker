import { expect, test } from "./fixtures";
import { uncoveredGlyphs } from "./rendering";
import { registerUser } from "./session";
import { addCard as addCardToSet, expectEditor, gridCards, toSet, typeLine } from "./cards";

// A set's name only has to be unique within its account, and every test makes a
// fresh account, so they can all share one short name. It must stay short and
// fixed: on a phone a longer or random title wraps onto a second line some of
// the time, which moves every box below it and made the layout snapshot flaky.
const SET_NAME = "Test set";

async function createSet(page) {
  const set = { name: SET_NAME, code: "TST" };
  await registerUser(page);
  await page.fill('.new-set input[name="name"]', set.name);
  await page.fill('.new-set input[name="code"]', set.code);
  await page.click(".new-set button");
  await expect(page).toHaveURL(/\/sets\//);
  await expect(page.locator("h1")).toHaveText(set.name);
  return set;
}

/** Adds a card and lands in its editor, so the next `fill` is on it. */
async function addCard(page) {
  await addCardToSet(page);
}

/** Types into a field and waits for the save that follows the pause. */
async function fillAndSave(page, selector: string, value: string) {
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "PUT" && r.ok()),
    page.fill(selector, value),
  ]);
}

test("pins every non-ASCII glyph to a vendored font", async ({ page }) => {
  await page.goto("/");
  expect(await uncoveredGlyphs(page)).toEqual([]);
});

test("a new set starts empty and takes cards, each opened in its own editor", async ({ page }) => {
  await createSet(page);
  await expect(page.locator(".empty")).toBeVisible();
  await addCard(page);
  await expect(page.locator(".card-grid"), "the editor shows one card, not the set").toHaveCount(0);
  await expect(page.locator(".crumbs")).toContainText("card 1 of 1");
  await addCard(page);
  await expect(page.locator(".crumbs")).toContainText("card 2 of 2");
  await toSet(page);
  // Collector numbers run 1..n in the order cards were added.
  await expect(gridCards(page)).toHaveCount(2);
  await expect(gridCards(page).first().locator(".mtg-foot span").first()).toHaveText(/^001\/002 • TST$/);
  await expect(page.locator(".set-meta")).toContainText("2 cards");
  // A card in the set opens its editor, and Previous / Next move between cards.
  await gridCards(page).nth(1).click();
  await expectEditor(page);
  await expect(page.locator(".crumbs")).toContainText("card 2 of 2");
  await expect(page.locator(".next-card")).toHaveCount(0);
  await page.click(".prev-card");
  await expect(page.locator(".crumbs")).toContainText("card 1 of 2");
});

test("the preview follows the form and the frame follows the mana cost", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const preview = page.locator(".preview .mtg-card");
  await expect(preview).toHaveClass(/frame-colorless/);

  await page.fill('input[name="name"]', "Mist Warden");
  await page.fill('input[name="mana_cost"]', "{1}{U}");
  await typeLine(page, "Creature — Merfolk Wizard");
  await page.fill('textarea[name="rules_text"]', "Flying\n{T}: Draw a card.");
  await page.click(".edit-template");
  await page.check('input[name="feature-power_toughness"]');
  await page.click(".apply-template");
  await page.fill('input[name="power_toughness"]', "2/3");
  await page.locator(".rarity-option", { hasText: "rare" }).click();

  await expect(preview).toHaveClass(/frame-u/);
  await expect(preview).toHaveClass(/rarity-rare/);
  await expect(preview.locator(".mtg-title")).toHaveText("Mist Warden");
  await expect(preview.locator(".mtg-cost .mana")).toHaveCount(2);
  await expect(preview.locator(".mtg-rules p")).toHaveCount(2);
  await expect(preview.locator(".mtg-rules .ms-tap")).toHaveCount(1);
  await expect(preview.locator(".mtg-pt")).toHaveText("2/3");

  await page.fill('input[name="mana_cost"]', "{W}{U}");
  await expect(preview).toHaveClass(/frame-gold/);
});

test("a mana cost needs braces only where a symbol is more than one character", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const cost = page.locator('input[name="mana_cost"]');
  await cost.pressSequentially("2uu");
  await expect(cost).toHaveValue("{2}{U}{U}");
  // Braces are for what needs them: a hybrid, or a number of two digits.
  await cost.pressSequentially("{w/u}");
  await expect(cost).toHaveValue("{2}{U}{U}{w/u}");
  await cost.pressSequentially("{10}");
  await expect(cost).toHaveValue("{2}{U}{U}{w/u}{10}");
  await expect(page.locator(".preview .mtg-cost .mana")).toHaveCount(5);
  // Spaces are not symbols; a symbol goes in one Backspace.
  await cost.fill("");
  await cost.pressSequentially("1 G");
  await expect(cost).toHaveValue("{1}{G}");
  await cost.press("Backspace");
  await expect(cost).toHaveValue("{1}");
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/frame-colorless/);
});

test("typing { opens a popup of symbols, in the cost and in the rules text", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const cost = page.locator('input[name="mana_cost"]');
  const rules = page.locator('textarea[name="rules_text"]');
  const keys = page.locator(".symbol-popup .symbol-key");
  const key = (symbol: string) => page.locator(`.symbol-popup .symbol-key[data-symbol="${symbol}"]`);

  await cost.focus();
  await expect(keys, "nothing is offered until a brace").toHaveCount(0);
  await cost.pressSequentially("{");
  await expect(key("W")).toBeVisible();
  await expect(key("T"), "a cost cannot tap").toHaveCount(0);
  await key("2").click();
  await expect(cost).toHaveValue("{2}");
  await expect(keys).toHaveCount(0);
  await cost.pressSequentially("{w/");
  await expect(keys.first()).toHaveAttribute("data-symbol", "W/U");
  expect(await keys.evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.symbol)), "only hybrids once there is a slash")
    .toEqual(["W/U", "W/B", "W/P", "W/U/P", "W/B/P"]);
  await cost.press("ArrowDown");
  await cost.press("Enter");
  await expect(cost).toHaveValue("{2}{W/B}");

  await rules.focus();
  await rules.pressSequentially("Tap: {");
  await expect(key("T")).toBeVisible();
  await key("T").click();
  await expect(rules).toHaveValue("Tap: {T}");
  await rules.pressSequentially(" {ta");
  await expect(keys).toHaveCount(1);
  await rules.press("Enter");
  await expect(rules).toHaveValue("Tap: {T} {T}");
  await rules.pressSequentially("{x");
  await rules.press("Escape");
  await expect(keys).toHaveCount(0);
  await expect(page.locator(".preview .mtg-rules .ms-tap")).toHaveCount(2);

  // The button does what typing a brace does, for a phone.
  await rules.fill("Add ");
  await page.getByRole("button", { name: "Insert a symbol into the rules text" }).click();
  await key("G").click();
  await expect(rules).toHaveValue("Add {G}");
});

test("long fields count against the limit the server set", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  await page.fill('textarea[name="rules_text"]', "Flying");
  await expect(page.locator("label", { has: page.locator('textarea[name="rules_text"]') }).locator(".count")).toHaveText("6/1500");
  await expect(page.locator('input[name="name"]')).toHaveAttribute("maxlength", "80");
});

test("edits survive a reload", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  await fillAndSave(page, 'input[name="name"]', "Persistent Pup");
  await page.reload();
  await expect(page.locator(".preview .mtg-title")).toHaveText("Persistent Pup");
  await expect(page.locator('input[name="name"]')).toHaveValue("Persistent Pup");
});

test("duplicating a card copies it to the end of the set and opens the copy", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  await fillAndSave(page, 'input[name="name"]', "Twin");
  await page.click(".duplicate-card");
  await expect(page.locator(".crumbs")).toContainText("card 2 of 2");
  await expect(page.locator('input[name="name"]')).toHaveValue("Twin");
  await expect(page.locator(".preview .mtg-foot span").first()).toHaveText(/^002\/002/);
});

test("deleting a card asks first, then renumbers the rest", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  await fillAndSave(page, 'input[name="name"]', "First");
  await addCard(page);
  await fillAndSave(page, 'input[name="name"]', "Second");
  await page.click(".prev-card");
  await expect(page.locator('input[name="name"]')).toHaveValue("First");

  await page.click(".delete-card");
  // Both dialogs live in the page; only the one that is asking is open.
  const asking = page.locator(".confirm-dialog[open]");
  await expect(asking).toBeVisible();
  await expect(asking).toContainText("First");
  await asking.locator(".confirm-cancel").click();
  await expect(asking).toHaveCount(0);

  await page.click(".delete-card");
  await asking.locator(".confirm-accept").click();
  // Back on the set, with the one that is left numbered 1.
  await expect(page.locator(".set-page")).toBeVisible();
  await expect(gridCards(page)).toHaveCount(1);
  await expect(page.locator(".card-grid .mtg-title")).toHaveText("Second");
  await expect(page.locator(".card-grid .mtg-foot span").first()).toHaveText(/^001\/001/);
});

test("a set can be renamed and deleted from its settings", async ({ page }) => {
  const set = await createSet(page);
  await page.fill('input[name="set-name"]', `${set.name} II`);
  await page.locator('input[name="set-name"]').blur();
  await expect(page.locator("h1")).toHaveText(`${set.name} II`);

  await page.click(".delete-set");
  await page.locator(".confirm-dialog[open] .confirm-accept").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(".sets-page")).toBeVisible();
  await expect(page.getByText(`${set.name} II`)).toHaveCount(0);
});

test("the editor fits a phone: nothing scrolls sideways", async ({ page }, info) => {
  test.skip(info.project.name !== "chromium-mobile");
  await createSet(page);
  await addCard(page);
  await addCard(page);
  await addCard(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "the page must not scroll sideways").toBeLessThanOrEqual(0);
  // The form stacks under the preview on a narrow screen.
  const stage = await page.locator(".stage").boundingBox();
  const form = await page.locator(".card-form").boundingBox();
  expect(form!.y).toBeGreaterThan(stage!.y + stage!.height - 1);
});

test("clicking preview fields edits the card and full form", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const preview = page.locator(".preview");
  // Editing happens on the card itself: the printed text becomes a field in the same place.
  await preview.getByRole("button", { name: "Edit name and mana cost" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const name = preview.getByLabel("Name", { exact: true });
  await expect(name).toBeFocused();
  await name.fill("Preview Pilot");
  await preview.getByLabel("Mana cost", { exact: true }).fill("{1}{U}");
  await preview.getByLabel("Mana cost", { exact: true }).press("Enter");
  await expect(preview.locator(".card-inline")).toHaveCount(0);
  await expect(page.locator('input[name="name"]')).toHaveValue("Preview Pilot");
  await expect(preview.locator(".mtg-card")).toHaveClass(/frame-u/);
  await preview.getByRole("button", { name: "Edit rules text and flavor text" }).click();
  const rules = preview.getByLabel("Rules text", { exact: true });
  await rules.fill("Flying");
  // Enter is a new paragraph in the rules text, not the end of the edit.
  await rules.press("Enter");
  await rules.pressSequentially("Haste");
  await preview.getByLabel("Flavor text", { exact: true }).fill("Above the clouds.");
  await page.locator(".missing").click();
  await expect(preview.locator(".card-inline")).toHaveCount(0);
  await expect(preview.locator(".mtg-box")).toContainText("Above the clouds.");
  await expect(preview.locator(".mtg-rules > p")).toHaveText(["Flying", "Haste"]);
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect(preview.locator(".mtg-title")).toHaveText("Preview Pilot");
  await expect(preview.locator(".mtg-box")).toContainText("Flying");
});

test("editing on the card: Tab moves between a part's fields, Escape and clicking away end it", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const preview = page.locator(".preview");
  await preview.getByRole("button", { name: "Edit name and mana cost" }).click();
  const name = preview.getByLabel("Name", { exact: true });
  const cost = preview.getByLabel("Mana cost", { exact: true });
  await name.fill("Tabbed");
  // The two fields of the name plate are one edit: tabbing between them keeps it open.
  await page.keyboard.press("Tab");
  await expect(cost).toBeFocused();
  await expect(name).toBeVisible();
  // The field sits where the printed text was, in the same plate.
  const plate = (await preview.locator(".mtg-name").boundingBox())!;
  const field = (await name.boundingBox())!;
  expect(field.x).toBeGreaterThanOrEqual(plate.x);
  expect(field.y + field.height).toBeLessThanOrEqual(plate.y + plate.height + 1);
  // Escape ends it, keeping what was typed.
  await page.keyboard.press("Escape");
  await expect(preview.locator(".card-inline")).toHaveCount(0);
  await expect(preview.locator(".mtg-title")).toHaveText("Tabbed");
  // Opening another part ends the first and starts the next.
  await preview.getByRole("button", { name: "Edit type line" }).click();
  await expect(preview.getByLabel("Type line", { exact: true })).toBeFocused();
  await preview.getByRole("button", { name: "Edit rules text and flavor text" }).click();
  await expect(preview.getByLabel("Type line", { exact: true })).toHaveCount(0);
  await expect(preview.getByLabel("Rules text", { exact: true })).toBeFocused();
  await expect(preview.locator(".card-inline-rules_text")).toHaveCount(1);
});

test("flavor text is at the bottom of the text box while rules start at the top", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  await page.fill('textarea[name="rules_text"]', "Flying");
  await page.fill('textarea[name="flavor_text"]', "Up and away.");
  const box = (await page.locator(".preview .mtg-box").boundingBox())!;
  const rules = (await page.locator(".preview .mtg-rules p").first().boundingBox())!;
  const flavor = (await page.locator(".preview .mtg-flavor").boundingBox())!;
  expect(rules.y - box.y, "rules start at the top").toBeLessThan(box.height * 0.2);
  expect(box.y + box.height - (flavor.y + flavor.height), "flavor ends at the bottom").toBeLessThan(box.height * 0.2);
  expect(flavor.y).toBeGreaterThan(rules.y + rules.height);
});

test("on the card, a { opens the symbol popup over the card, which is never clipped", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const preview = page.locator(".preview");
  await preview.getByRole("button", { name: "Edit rules text and flavor text" }).click();
  const rules = preview.getByLabel("Rules text", { exact: true });
  await rules.pressSequentially("Add {");
  const popup = page.locator(".symbol-popup:popover-open");
  await expect(popup).toBeVisible();
  const open = (await popup.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(open.x).toBeGreaterThanOrEqual(0);
  expect(open.x + open.width).toBeLessThanOrEqual(viewport.width);
  await popup.locator('.symbol-key[data-symbol="R"]').click();
  await expect(rules).toHaveValue("Add {R}");
  await expect(rules, "the field keeps the caret while a symbol is chosen").toBeFocused();
  await expect(preview.locator(".card-inline")).toHaveCount(2);
  await rules.pressSequentially(" and {x");
  await rules.press("Escape");
  await expect(popup, "Escape closes the popup first").toBeHidden();
  await expect(rules, "and leaves the edit open").toBeVisible();
});

test("a part edited on the card can be seen being edited: ringed, grown to fit, and clear of its neighbours", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const preview = page.locator(".preview");
  await preview.getByRole("button", { name: "Edit rules text and flavor text" }).click();
  const rules = preview.getByLabel("Rules text", { exact: true });
  await rules.fill("One\nTwo\nThree\nFour");
  // The field is as tall as its text, so no line is scrolled out of sight.
  const [scroll, height] = await rules.evaluate((el: HTMLTextAreaElement) => [el.scrollHeight, el.clientHeight]);
  expect(scroll).toBeLessThanOrEqual(height + 1);
  await expect(preview.locator(".mtg-box")).toHaveClass(/is-editing/);
  await expect(preview.locator(".mtg-box")).toHaveCSS("outline-style", "solid");
  await expect(rules).toHaveCSS("caret-color", /rgb/);
  // The stat sits above the text box while it is edited, so it is not hidden behind it.
  await page.click(".edit-template");
  await page.check('input[name="feature-power_toughness"]');
  await page.click(".apply-template");
  await preview.getByRole("button", { name: /Edit power/i }).click();
  const stat = preview.locator(".mtg-pt");
  await expect(stat).toHaveClass(/is-editing/);
  const point = (await stat.boundingBox())!;
  const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [point.x + point.width / 2, point.y + point.height / 2]);
  expect(String(top)).toContain("card-inline");
});

test("the set page shows every card and its settings", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  await fillAndSave(page, 'input[name="name"]', "Ash");
  await addCard(page);
  await fillAndSave(page, 'input[name="name"]', "Bog");
  await toSet(page);
  await expect(page.locator(".card-grid .mtg-title")).toHaveText(["Ash", "Bog"]);
  await expect(page.locator(".set-settings")).toBeVisible();
  await expect(page.locator(".creator"), "the set page is not an editor").toHaveCount(0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "the page must not scroll sideways").toBeLessThanOrEqual(0);
});
