import { expect, test } from "./fixtures";
import { registerUser } from "./session";
import { expectEditor, gridCards, openField, toSet, fillField } from "./cards";

async function newSet(page, code: string, add = true) {
  await registerUser(page);
  await page.fill('.new-set input[name="name"]', `Looks ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`);
  await page.fill('.new-set input[name="code"]', code);
  await page.click(".new-set button");
  await expect(page.locator("h1")).toBeVisible();
  if (!add) return;
  await page.click(".add-card");
  await page.getByRole("button", { name: "Start editing" }).click();
  await expectEditor(page);
}

/** The names of the templates a Card setup (or one face of it) offers. */
const names = (group) => group.getByRole("group", { name: "Template" }).locator("label").allTextContents();

/** The spell inset on a face. */
const spell = (face) => face.locator(".mtg-type[data-part-face=half]");

/** The picker's option for one template. */
const option = (page, id: string) => page.locator(`.look-option:has(input[name="template"][value="${id}"])`);

test("a card can be given a layout and a frame colour, and keeps them", async ({ page }) => {
  await newSet(page, "LOK");
  await fillField(page, "mana_cost", "{R}");
  const preview = page.locator(".preview .mtg-card");
  await expect(preview).toHaveClass(/tpl-modern/);
  await expect(preview).toHaveClass(/frame-r/);
  await page.click(".edit-template");
  // The standard face offers its compatible layouts, including Saga.
  await expect(page.locator(".look-option")).toHaveCount(7);
  await expect(option(page, "saga").locator("input")).toBeEnabled();
  await expect(option(page, "saga").locator(".look-thumb .mtg-card")).toHaveClass(/lay-saga/);

  await option(page, "saga").click();
  await page.click(".apply-template");
  await expect(preview).toHaveClass(/lay-saga/);
  // The frame colour is a dialog off the tools under the card, and applies as it is chosen.
  await page.click(".edit-frame");
  await page.locator(".tint-option", { hasText: "Gold" }).click();
  await expect(preview).toHaveClass(/frame-gold/);
  await page.click(".frame-done");
  await expect(page.locator(".frame-dialog[open]")).toHaveCount(0);
  await expect(page.locator(".save-state")).toHaveText(/Saved/);

  await page.reload();
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/lay-saga/);
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/frame-gold/);

  // Auto goes back to following the mana cost.
  await page.click(".edit-frame");
  await page.locator(".tint-option.tint-auto").click();
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/frame-r/);
  await page.click(".frame-done");
});

test("setup adds and locks required features while switching preserves shared fields", async ({ page }) => {
  await newSet(page, "NEED");
  await page.fill('input[name="name"]', "Siege");
  await fillField(page, "mana_cost", "{R}");
  await page.click(".edit-template");
  await option(page, "battle").click();
  const defense = page.locator('input[name="feature-defense"]');
  await expect(defense).toBeChecked();
  await expect(defense).toBeDisabled();
  await expect(page.locator('input[name="feature-power_toughness"]')).toBeDisabled();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/lay-modern/);

  await page.click(".edit-template");
  await option(page, "battle").click();
  await page.click(".apply-template");
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/lay-battle/);
  await expect(page.locator('input[name="name"]')).toHaveValue("Siege");
  await expect(await openField(page, "mana_cost")).toHaveValue("{R}");
  await page.locator(".preview").getByRole("button", { name: "Edit defense" }).click();
  await page.locator(".preview").getByLabel("Defense", { exact: true }).fill("5");
  await page.locator(".preview").getByLabel("Defense", { exact: true }).press("Enter");
  await expect(page.locator(".preview .mtg-pt")).toHaveText("5");
});

test("the set has one look, and a card that names its own layout keeps it", async ({ page }) => {
  await newSet(page, "DEF");
  await toSet(page);
  await page.click(".add-card");
  await page.getByRole("button", { name: "Start editing" }).click();
  await expectEditor(page);
  await toSet(page);
  await expect(gridCards(page)).toHaveCount(2);
  await expect(page.locator(".card-grid .mtg-card.lay-modern")).toHaveCount(2);

  // The set's default is the one look, and only a look may be chosen.
  await expect(page.locator('select[name="default-template"] option')).toHaveText(["Modern"]);

  // A card that names a layout is drawn by it, and stays that way across a reload.
  await gridCards(page).first().click();
  await expectEditor(page);
  await page.click(".edit-template");
  await option(page, "saga").click();
  await page.click(".apply-template");
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/lay-saga/);
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  // The set's default look is chosen in the set's settings, not from a card.
  await expect(page.getByRole("button", { name: /every card in the set/i })).toHaveCount(0);

  await page.reload();
  await toSet(page);
  await expect(page.locator(".card-grid .mtg-card.lay-saga")).toHaveCount(1);
  await expect(page.locator(".card-grid .mtg-card.lay-modern")).toHaveCount(1);
});

test("a two-halved layout draws the card and its second half at once", async ({ page }) => {
  await newSet(page, "SPL", false);
  await page.click(".add-card");
  await page.getByRole("group", { name: "Card structure" }).getByRole("radio", { name: "Split", exact: true }).check();
  const setup = page.getByRole("dialog", { name: "Card setup" });
  await expect(setup.getByRole("group", { name: "Front" })).toHaveCount(0);
  await expect(setup.getByRole("group", { name: "Back" })).toHaveCount(0);
  await setup.getByRole("button", { name: "Start editing" }).click();
  const typed = () => page.locator('.preview input[name="name"]').evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
  const halves = page.locator(".preview .mtg-name");
  await fillField(page, "mana_cost", "{1}{R}", halves.first());
  await page.locator('.preview input[name="name"]').first().fill("Left Half");
  await page.getByRole("button", { name: "Edit second half art" }).click();
  await expect(page.getByRole("dialog", { name: "Card art" })).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Card art" })).toBeHidden();
  await expect(page.locator(".card-tools .face-tab.chosen")).toHaveText("Right");
  await page.locator('.card-tools .face-tab:has-text("Left")').click();
  const half = page.locator(".preview .mtg-name[data-part-face=half]").getByLabel("Name", { exact: true });
  await half.fill("Right Half");
  await half.press("Enter");
  await expect(page.locator('.preview input[name="name"]').last()).toHaveValue("Right Half");
  await fillField(page, "mana_cost", "{2}{U}", halves.last());
  await page.locator('.face-tab:has-text("Left")').click();
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/lay-split/);
  // Both halves are drawn, and neither gets the transform marker.
  expect(await typed()).toEqual(["Left Half", "Right Half"]);
  await expect(page.locator(".preview .mtg-box")).toHaveCount(2);
  await expect(page.locator(".preview .mtg-dfc")).toHaveCount(0);
  await expect(page.locator(".flip-card")).toHaveCount(0);
  await expect(page.locator(".save-state")).toHaveText(/Saved/);

  await page.reload();
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/lay-split/);
  expect(await typed()).toEqual(["Left Half", "Right Half"]);
  await page.getByRole("button", { name: "Card setup" }).click();
  await expect(setup.getByRole("group", { name: "Card structure" }).getByRole("radio", { name: "Split", exact: true })).toBeChecked();
  await setup.getByRole("radio", { name: "Standard", exact: true }).check();
  await expect(setup.getByRole("status")).toContainText("removes");
  await setup.getByRole("button", { name: "Apply structure" }).click();
  expect(await typed()).toEqual(["Left Half"]);
  await expect(page.locator(".card-tools .face-tab")).toHaveCount(0);
});

test("Standard setup presents only the three structures and creates one face", async ({ page }) => {
  await newSet(page, "NEW", false);
  await page.click(".add-card");
  const setup = page.getByRole("dialog", { name: "Card setup" });
  const choices = setup.getByRole("group", { name: "Card structure" });
  await expect(choices.getByRole("radio")).toHaveCount(3);
  await expect(choices.getByRole("radio", { name: "Standard" })).toBeChecked();
  await expect(setup.locator(".look-option")).toHaveCount(0);
  await setup.getByRole("button", { name: "Start editing" }).click();
  await expectEditor(page);
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/lay-modern/);
  await expect(page.locator(".card-tools .face-tab")).toHaveCount(0);
});

test("Card setup then offers a template, and only those that fit the structure chosen", async ({ page }) => {
  await newSet(page, "TPL", false);
  await page.click(".add-card");
  const setup = page.getByRole("dialog", { name: "Card setup" });
  const structure = setup.getByRole("group", { name: "Card structure" });

  // One face: the single-faced templates, and none that need a second half.
  const single = (await names(setup)).map((name) => name.trim());
  expect(single).toContain("Saga");
  expect(single).toContain("Modern");
  expect(single).not.toContain("Split");
  expect(single).not.toContain("Adventure");
  await expect(setup.getByRole("group", { name: "Template" }).getByRole("radio").first()).toBeChecked();

  // Split: only templates that draw two halves.
  await structure.getByRole("radio", { name: "Split", exact: true }).check();
  const split = (await names(setup)).map((name) => name.trim());
  expect(split).toEqual(expect.arrayContaining(["Split", "Fuse", "Adventure"]));
  expect(split).not.toContain("Saga");
  await expect(setup.getByRole("group", { name: "Template" }).getByRole("radio", { name: "Split", exact: true })).toBeChecked();
  await setup.getByRole("group", { name: "Template" }).getByRole("radio", { name: "Fuse" }).check();

  // Double-faced: a template for each face, each limited by that face's own structure.
  await structure.getByRole("radio", { name: "Double-faced" }).check();
  const front = setup.locator(".face-setup").first();
  const back = setup.locator(".face-setup").last();
  await expect(front.getByRole("group", { name: "Template" })).toBeVisible();
  await back.getByRole("group", { name: "Template" }).getByRole("radio", { name: "Saga" }).check();
  await front.getByRole("group", { name: "Front" }).getByRole("radio", { name: "Standard" }).check();
  expect((await names(front)).map((name) => name.trim())).not.toContain("Fuse");
  await front.getByRole("group", { name: "Template" }).getByRole("radio", { name: "Token", exact: true }).check();
  await setup.getByRole("button", { name: "Start editing" }).click();
  await expectEditor(page);
  await expect(page.locator('.preview-face[data-face="front"] .mtg-card')).toHaveClass(/lay-token/);
  await expect(page.locator('.preview-face[data-face="back"] .mtg-card')).toHaveClass(/lay-saga/);
});

test("a double-faced card can have a typed spell inset on each face", async ({ page }) => {
  await newSet(page, "INS", false);
  await page.click(".add-card");
  await page.getByRole("radio", { name: "Double-faced" }).check();
  const setup = page.getByRole("dialog", { name: "Card setup" });
  const front = setup.getByRole("group", { name: "Front", exact: true });
  const back = setup.getByRole("group", { name: "Back", exact: true });
  await expect(front.getByRole("radio", { name: "Standard" })).toBeChecked();
  await expect(back.getByRole("radio", { name: "Standard" })).toBeChecked();
  await front.getByRole("radio", { name: "Split" }).check();
  await back.getByRole("radio", { name: "Split" }).check();
  await setup.getByRole("button", { name: "Start editing" }).click();
  await expect(page.locator(".card-tools .face-tab")).toHaveText(["Front", "Front right", "Back", "Back right"]);
  await page.click(".edit-template");
  const options = page.getByRole("dialog", { name: "Template and fields" });
  await option(page, "omen").click();
  await options.getByRole("button", { name: "Omen spell", exact: true }).click();
  await expect(options.getByLabel("Half type")).toHaveValue("Instant — Omen");
  await expect(options.locator(".look-option")).toHaveCount(0);
  await options.getByLabel("Half type").selectOption("Sorcery — Omen");
  await options.getByRole("button", { name: "Back", exact: true }).click();
  await option(page, "prepared").click();
  await options.getByRole("button", { name: "Back Prepared spell", exact: true }).click();
  await expect(options.getByLabel("Half type")).toHaveValue("Instant");
  await options.getByLabel("Half type").selectOption("Sorcery");
  await options.getByRole("button", { name: "Apply changes" }).click();

  const frontCard = page.locator('.preview-face[data-face="front"] .mtg-card');
  const backCard = page.locator('.preview-face[data-face="back"] .mtg-card');
  await expect(frontCard).toHaveClass(/lay-omen/);
  await expect(spell(frontCard)).toHaveText("Sorcery — Omen");
  await expect(frontCard.locator(".mtg-dfc")).toHaveCount(1);
  const omenBounds = (await spell(frontCard).boundingBox())!;
  const frontBounds = (await frontCard.boundingBox())!;
  expect(omenBounds.x).toBeLessThan(frontBounds.x + frontBounds.width / 2);
  await expect(backCard).toHaveClass(/lay-prepared/);
  await expect(spell(backCard)).toHaveText("Sorcery");
  await expect(backCard.locator(".mtg-dfc")).toHaveClass(/dfc-back/);
  const prepBounds = (await spell(backCard).boundingBox())!;
  const backBounds = (await backCard.boundingBox())!;
  expect(prepBounds.x).toBeGreaterThanOrEqual(backBounds.x + backBounds.width / 2 - 0.5);
});

for (const splitFace of ["Front", "Back"]) {
  test(`double-faced setup allows only the ${splitFace.toLowerCase()} to be split`, async ({ page }) => {
    await newSet(page, "MIX", false);
    await page.click(".add-card");
    const setup = page.getByRole("dialog", { name: "Card setup" });
    await setup.getByRole("radio", { name: "Double-faced" }).check();
    await setup.getByRole("group", { name: splitFace, exact: true }).getByRole("radio", { name: "Split" }).check();
    await setup.getByRole("button", { name: "Start editing" }).click();
    await expect(page.locator('.preview-face[data-face="front"] .mtg-card')).toHaveClass(splitFace === "Front" ? /lay-split/ : /lay-modern/);
    await expect(page.locator('.preview-face[data-face="back"] .mtg-card')).toHaveClass(splitFace === "Back" ? /lay-split/ : /lay-modern/);
    await page.reload();
    await expect(page.locator(".card-tools .face-tab")).toHaveCount(3);
  });
}
