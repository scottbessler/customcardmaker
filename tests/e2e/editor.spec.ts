import { expect, test } from "./fixtures";
import { uncoveredGlyphs } from "./rendering";
import { registerUser } from "./session";
import { addCard as addCardToSet, openField, expectEditor, gridCards, toSet, typeLine, fillField, fillStat } from "./cards";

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
  await fillField(page, "mana_cost", "{1}{U}");
  await typeLine(page, "Creature — Merfolk Wizard");
  await fillField(page, "rules_text", "Flying\n{T}: Draw a card.");
  await fillStat(page, "2/3");
  await page.locator('.preview select[name="rarity"]').selectOption("rare");

  await expect(preview).toHaveClass(/frame-u/);
  await expect(preview).toHaveClass(/rarity-rare/);
  await expect(preview.locator('input[name="name"]')).toHaveValue("Mist Warden");
  await expect(preview.locator(".mtg-cost .mana")).toHaveCount(2);
  await expect(preview.locator(".mtg-rules p")).toHaveCount(2);
  await expect(preview.locator(".mtg-rules .ms-tap")).toHaveCount(1);
  await expect(preview.locator(".mtg-pt")).toHaveText("2/3");

  await fillField(page, "mana_cost", "{W}{U}");
  await expect(preview).toHaveClass(/frame-gold/);
});

test("a mana cost needs braces only where a symbol is more than one character", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const cost = await openField(page, "mana_cost");
  await cost.pressSequentially("2uu");
  await expect(cost).toHaveValue("{2}{U}{U}");
  // Braces are for what needs them: a hybrid, or a number of two digits.
  await cost.pressSequentially("{w/u}");
  await expect(cost).toHaveValue("{2}{U}{U}{w/u}");
  await cost.pressSequentially("{10}");
  await expect(cost).toHaveValue("{2}{U}{U}{w/u}{10}");
  // Spaces are not symbols; a symbol goes in one Backspace.
  await cost.fill("");
  await cost.pressSequentially("1 G");
  await expect(cost).toHaveValue("{1}{G}");
  await cost.press("Backspace");
  await expect(cost).toHaveValue("{1}");
  await cost.press("Escape");
  await expect(page.locator(".preview .mtg-cost .mana")).toHaveCount(1);
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/frame-colorless/);
});

test("focusing the mana cost offers every symbol; typing { narrows them", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const cost = await openField(page, "mana_cost");
  const keys = page.locator(".symbol-popup:popover-open .symbol-key");
  const key = (symbol: string) => page.locator(`.symbol-popup:popover-open .symbol-key[data-symbol="${symbol}"]`);
  const tab = (name: string) => page.locator(".symbol-popup:popover-open").getByRole("tab", { name });

  await expect(key("W")).toBeVisible();
  await expect(key("T"), "a cost cannot tap").toHaveCount(0);
  // Tabs for the kinds of symbol; the grid stays open for the next one.
  await key("2").click();
  await key("U").click();
  await key("U").click();
  await expect(cost).toHaveValue("{2}{U}{U}");
  await tab("Hybrid").click();
  await key("W/U").click();
  await tab("Phyrexian").click();
  await key("G/P").click();
  await expect(cost).toHaveValue("{2}{U}{U}{W/U}{G/P}");
  await expect(cost, "the caret stays in the field").toBeFocused();

  await cost.fill("");
  await cost.pressSequentially("{w/");
  expect(await keys.evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.symbol)), "only hybrids once there is a slash")
    .toEqual(["W/U", "W/B", "W/P", "W/U/P", "W/B/P"]);
  await cost.press("ArrowDown");
  await cost.press("Enter");
  await expect(cost).toHaveValue("{W/B}");
  await expect(keys, "a brace closed is done").toHaveCount(0);
});

test("the symbol grid has a backspace key that takes back the last symbol, or the last character", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const cost = await openField(page, "mana_cost");
  const grid = page.locator(".symbol-popup:popover-open");
  const key = (symbol: string) => grid.locator(`.symbol-key[data-symbol="${symbol}"]`);
  await key("2").click();
  await key("U").click();
  await key("10").click();
  await expect(cost).toHaveValue("{2}{U}{10}");
  const back = grid.getByRole("button", { name: "Backspace" });
  // A whole symbol at a time, so `{10}` is one press, not three.
  await back.click();
  await expect(cost).toHaveValue("{2}{U}");
  await back.click();
  await back.click();
  await expect(cost).toHaveValue("");
  await back.click();
  await expect(cost, "nothing left to take back").toHaveValue("");
  await expect(grid, "the grid stays open").toBeVisible();
  await expect(cost, "and the caret stays in the field").toBeFocused();
});

test("the bar for the text stands on the top of the text box it is for, inside the card", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  await openField(page, "rules_text");
  const bar = page.locator(".preview .text-toolbar");
  await expect(bar).toBeVisible();
  const [box, tools, card] = [(await page.locator(".preview .mtg-box").boundingBox())!, (await bar.boundingBox())!, (await page.locator(".preview .mtg-card").boundingBox())!];
  expect(Math.abs(tools.y + tools.height - box.y), "its foot is on the box's top edge").toBeLessThan(2);
  expect(Math.abs(tools.x - box.x), "lined up with the box's left edge").toBeLessThan(2);
  expect(tools.x + tools.width, "inside the card").toBeLessThanOrEqual(card.x + card.width + 1);
});

test("typing { in the rules text opens symbols, and the toolbar's button opens them all", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const rules = await openField(page, "rules_text");
  const keys = page.locator(".symbol-popup:popover-open .symbol-key");
  const key = (symbol: string) => page.locator(`.symbol-popup:popover-open .symbol-key[data-symbol="${symbol}"]`);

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
  await expect(rules, "Escape closed the popup first").toBeVisible();

  await rules.fill("Add ");
  await page.getByRole("button", { name: "Symbols", exact: true }).click();
  await expect(page.locator(".symbol-popup:popover-open").getByRole("tab", { name: "Other" })).toBeVisible();
  await key("G").click();
  await expect(rules).toHaveValue("Add {G}");
  await page.locator('.preview input[name="name"]').click();
  await expect(page.locator(".preview .mtg-rules .ms-g")).toHaveCount(1);
});

test("the bar under the text bolds, italicises and underlines, and adds a dash and a bullet", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const rules = await openField(page, "rules_text");
  await rules.fill("Flying and haste");
  await rules.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 6));
  await page.getByRole("button", { name: "Bold" }).click();
  await expect(rules).toHaveValue("[b]Flying[/b] and haste");
  await rules.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(el.value.length - 5, el.value.length));
  await page.getByRole("button", { name: "Italic" }).click();
  await page.getByRole("button", { name: "Em dash" }).click();
  await page.getByRole("button", { name: "Bullet" }).click();
  await expect(rules).toHaveValue("[b]Flying[/b] and [i]haste[/i]—•");
  await expect(rules, "the caret stays in the text").toBeFocused();
  await page.locator('.preview input[name="name"]').click();
  const line = page.locator(".preview .mtg-rules p").first();
  await expect(line.locator(".fmt-b")).toHaveText("Flying");
  await expect(line.locator(".fmt-i")).toHaveText("haste");
  await expect(line).not.toContainText("[b]");
});

test("Ctrl+B, Ctrl+I and Ctrl+U format the selected text, and are the same as the buttons", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const rules = await openField(page, "rules_text");
  await rules.fill("Flying and haste");
  await rules.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 6));
  await rules.press("Control+b");
  await expect(rules).toHaveValue("[b]Flying[/b] and haste");
  await rules.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(el.value.length - 5, el.value.length));
  await rules.press("Control+i");
  await rules.press("Control+u");
  await expect(rules).toHaveValue("[b]Flying[/b] and [i]haste[/i][u][/u]");
  await expect(rules, "the shortcut does not leave the field").toBeFocused();
});

test("the reminder-text picker puts a keyword and its reminder in the rules", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const rules = await openField(page, "rules_text");
  await page.getByRole("button", { name: "Reminder text" }).click();
  const filter = page.getByRole("textbox", { name: "Filter keywords" });
  await expect(filter).toBeFocused();
  await filter.fill("lifel");
  await expect(page.locator(".reminder-option")).toHaveText(["Lifelink"]);
  await page.locator(".reminder-option").click();
  await expect(rules).toHaveValue("Lifelink (Damage dealt by this creature also causes you to gain that much life.)");
  await expect(rules, "the caret goes back to the text").toBeFocused();
  await page.locator('.preview input[name="name"]').click();
  await expect(page.locator(".preview .mtg-rules .reminder")).toContainText("Damage dealt");
});

test("the name, type, stats and artist are always fields on the card, and the form holds none of them", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const preview = page.locator(".preview");
  await Promise.all(["name", "artist"].map((name) => expect(preview.locator(`input[name="${name}"]`)).toBeVisible()));
  // The type line and the stats read as printed until they are touched.
  await expect(preview.locator('input[name="type_main"]')).toHaveCount(0);
  await expect(preview.locator(".type-pill")).toHaveCount(0);
  await expect(preview.locator('select[name="rarity"]')).toHaveCount(1);
  await expect(preview.locator(".mtg-pt"), "a card with no power has no box for it").toHaveCount(0);
  await expect(page.locator(".card-form"), "there is no form beside the card").toHaveCount(0);
  // The cost and the text box show as printed until they are touched.
  await expect(preview.locator('input[name="mana_cost"]')).toHaveCount(0);
  await expect(preview.locator('textarea[name="rules_text"]')).toHaveCount(0);
  await preview.locator(".mtg-box .card-edit-target").click();
  await expect(preview.locator('textarea[name="rules_text"]')).toBeFocused();
  await expect(preview.locator('textarea[name="flavor_text"]')).toBeVisible();
  // Leaving the text puts the printed text back.
  await preview.locator('input[name="name"]').click();
  await expect(preview.locator('textarea[name="rules_text"]')).toHaveCount(0);
});

test("power and toughness are two fields either side of a slash", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  await typeLine(page, "Creature");
  const box = page.locator(".preview .mtg-pt");
  await fillStat(page, "*/1+*");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect(box).toHaveText("*/1+*");
  // Touched, it is the two fields; empty, the box is still there to be filled in.
  await box.locator(".card-edit-target").click();
  await expect(page.locator('.preview input[name="power"]')).toHaveValue("*");
  await expect(page.locator('.preview input[name="toughness"]')).toHaveValue("1+*");
  await fillStat(page, "/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect(box).toHaveText("—");
});

test("edits survive a reload", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  await fillAndSave(page, 'input[name="name"]', "Persistent Pup");
  await page.reload();
  await expect(page.locator('.preview input[name="name"]')).toHaveValue("Persistent Pup");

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
  // The tools are under the card, and fit the width.
  const card = (await page.locator(".preview").boundingBox())!;
  const tools = (await page.locator(".card-tools").boundingBox())!;
  expect(tools.y).toBeGreaterThanOrEqual(card.y + card.height);
  expect(tools.x + tools.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("editing on the card: fields are always there, the cost and text swap in, Tab walks them, Escape and clicking away end it", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const preview = page.locator(".preview");
  const name = preview.getByLabel("Name", { exact: true });
  // No click opens the name: it is a field already, in the plate where the printed name is.
  await name.fill("Tabbed");
  const plate = (await preview.locator(".mtg-name").boundingBox())!;
  const field = (await name.boundingBox())!;
  expect(field.x).toBeGreaterThanOrEqual(plate.x);
  expect(field.y + field.height).toBeLessThanOrEqual(plate.y + plate.height + 1);
  // Tab lands on the printed cost, which becomes its field as it takes the caret.
  await page.keyboard.press("Tab");
  const cost = preview.getByLabel("Mana cost", { exact: true });
  await expect(cost).toBeFocused();
  await cost.fill("{1}{U}");
  await expect(preview.locator(".mtg-card")).toHaveClass(/frame-u/);
  // Enter or Escape ends it, keeping what was typed, and the symbols are drawn again.
  await cost.press("Enter");
  await expect(preview.locator('input[name="mana_cost"]')).toHaveCount(0);
  await expect(preview.locator(".mtg-cost .mana")).toHaveCount(2);
  await expect(name).toHaveValue("Tabbed");
  // Opening the text box ends nothing else, and clicking away puts the printed text back.
  await preview.getByRole("button", { name: "Edit rules text and flavor text" }).click();
  const rules = preview.getByLabel("Rules text", { exact: true });
  await expect(rules).toBeFocused();
  await rules.fill("Flying");
  // Enter is a new paragraph in the rules text, not the end of the edit.
  await rules.press("Enter");
  await rules.pressSequentially("Haste");
  await preview.getByLabel("Flavor text", { exact: true }).fill("Above the clouds.");
  await page.locator(".crumb-where").click();
  await expect(preview.locator('textarea[name="rules_text"]')).toHaveCount(0);
  await expect(preview.locator(".mtg-box")).toContainText("Above the clouds.");
  await expect(preview.locator(".mtg-rules > p")).toHaveText(["Flying", "Haste"]);
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect(name).toHaveValue("Tabbed");
  await expect(preview.locator(".mtg-box")).toContainText("Flying");
});

test("flavor text is at the bottom of the text box while rules start at the top", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  await fillField(page, "rules_text", "Flying");
  await fillField(page, "flavor_text", "Up and away.");
  await page.locator('.preview input[name="name"]').click();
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
  await rules.pressSequentially(" and {x");
  await rules.press("Escape");
  await expect(popup, "Escape closes the popup first").toBeHidden();
  await expect(rules, "and leaves the edit open").toBeVisible();
});

test("the part being edited is ringed, grows to fit, and the stat is not hidden behind the text box", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const preview = page.locator(".preview");
  // A creature, so there is a stat (the bar of tools stands over the type line while the text is edited).
  await typeLine(page, "Creature");
  await preview.getByRole("button", { name: "Edit rules text and flavor text" }).click();
  const rules = preview.getByLabel("Rules text", { exact: true });
  await rules.fill("One\nTwo\nThree\nFour");
  // The field is as tall as its text, so no line is scrolled out of sight.
  const [scroll, height] = await rules.evaluate((el: HTMLTextAreaElement) => [el.scrollHeight, el.clientHeight]);
  expect(scroll).toBeLessThanOrEqual(height + 1);
  await expect(preview.locator(".mtg-box")).toHaveClass(/is-editing/);
  await expect(preview.locator(".mtg-box")).toHaveCSS("outline-style", "solid");
  await expect(rules).toHaveCSS("caret-color", /rgb/);
  // The stats stand above the text box, so the box's ring does not hide them.
  const stat = (await preview.locator(".mtg-pt").boundingBox())!;
  const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [stat.x + stat.width / 4, stat.y + stat.height / 2]);
  expect(String(top), "the stat is on top of the text box").toContain("card-edit-target");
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

test("the tools are together under the card, and the frame is a dialog", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const card = (await page.locator(".preview").boundingBox())!;
  const tools = page.locator(".card-tools");
  const box = (await tools.boundingBox())!;
  expect(box.y, "under the card").toBeGreaterThanOrEqual(card.y + card.height);
  await Promise.all(["Card setup", "Frame", "Duplicate", "Delete"].map((name) =>
    expect(tools.getByRole("button", { name, exact: true })).toBeVisible()));
  await expect(page.locator(".card-form, .set-default-template")).toHaveCount(0);

  await tools.getByRole("button", { name: "Frame", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Frame" });
  await expect(dialog).toBeVisible();
  await dialog.locator(".tint-option", { hasText: "Red" }).click();
  await expect(page.locator(".preview .mtg-card"), "applied as it is chosen").toHaveClass(/frame-r/);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/frame-r/);
});

test("the art control is unseen until the pointer is on the art, then it says what it does", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const control = page.locator(".preview .card-art-control");
  await expect(control).toHaveCSS("color", "rgba(0, 0, 0, 0)");
  await expect(control).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await page.locator(".preview .card-art-zone").hover();
  await expect(control).not.toHaveCSS("color", "rgba(0, 0, 0, 0)");
  await expect(control).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  // It is the whole art box, so pressing anywhere on the art opens it.
  const [art, press] = [(await page.locator(".preview .mtg-art").boundingBox())!, (await control.boundingBox())!];
  expect(press.width).toBeGreaterThanOrEqual(art.width - 1);
  expect(press.height).toBeGreaterThanOrEqual(art.height - 1);
  await control.click();
  await expect(page.getByRole("dialog", { name: "Card art" })).toBeVisible();
});

test("a legendary card wears a crown that rises out of its frame, and others do not", async ({ page }) => {
  await createSet(page);
  await addCard(page);
  const frameEl = page.locator(".preview .mtg-frame");
  const crown = () => frameEl.evaluate((el) => {
    const style = getComputedStyle(el, "::before");
    return { content: style.content, image: style.backgroundImage, height: Number.parseFloat(style.height), top: Number.parseFloat(style.top) };
  });
  expect((await crown()).content, "a plain card has no crown").toBe("none");
  await typeLine(page, "Legendary Creature — Elf");
  const width = (await page.locator(".preview .mtg-card").boundingBox())!.width;
  const risen = await crown();
  expect(risen.image, "the crown is a picture of one").toMatch(/crown-/);
  expect(risen.top, "standing up out of the frame, over its border").toBeLessThan(-width * 0.03);
  expect(risen.height, "over the name plate and down the rails").toBeGreaterThan(width * 0.3);
  const card = page.locator(".preview .mtg-card");
  const frame = () => card.evaluate((el) => el.getAttribute("style") ?? "");
  await fillField(page, "mana_cost", "{R}");
  await expect(card).toHaveClass(/frame-r/);
  expect(await frame(), "one colour keeps its own tint").toContain("text-red.webp");
  await fillField(page, "mana_cost", "{W}{U}");
  await expect(card).toHaveClass(/frame-gold/);
  const parts = await frame();
  expect(parts, "two colours are the gold border").toContain("border-gold.webp");
  expect(parts, "with the tint that runs from one colour to the other").toContain("text-white-blue.webp");
  expect(parts).toContain("crown-white-blue.webp");
});

test("the type suggestions sit right under the type line, in the card, and follow it as the page scrolls", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await createSet(page);
  await addCard(page);
  await typeLine(page, "Creature");
  await page.locator('.preview input[name="type_sub"]').pressSequentially("zombi");
  const list = page.locator(".preview .type-popup");
  await expect(list).toBeVisible();
  const gap = async () => {
    const [plate, open] = [(await page.locator(".preview .mtg-type").boundingBox())!, (await list.boundingBox())!];
    return { left: open.x - plate.x, below: open.y - (plate.y + plate.height) };
  };
  const first = await gap();
  expect(Math.abs(first.left), "lined up with the plate").toBeLessThan(2);
  expect(first.below, "just under it").toBeGreaterThanOrEqual(0);
  expect(first.below).toBeLessThan(12);
  await page.evaluate(() => window.scrollBy(0, 60));
  await expect.poll(async () => Math.abs((await gap()).below - first.below), { message: "it moves with the card" }).toBeLessThan(2);
  expect(Math.abs((await gap()).left - first.left)).toBeLessThan(2);
});
