import { expect, test } from "./fixtures";
import { registerUser } from "./session";
import { typeLine, expectEditor, fillField, fillStat, fillStatField } from "./cards";

async function newCard(page) {
  await registerUser(page, "typer");
  await page.fill('.new-set input[name="name"]', "Features");
  await page.fill('.new-set input[name="code"]', "FTR");
  await page.click(".new-set button");
  await expect(page.locator("h1")).toBeVisible();
  await page.click(".add-card");
  await page.getByRole("button", { name: "Start editing" }).click();
  await expectEditor(page);
}

test("the type line says which fields a card has and so which it must have", async ({ page }) => {
  await newCard(page);
  const missing = page.locator(".missing");
  // A new card has a mana cost: a name and a type line are what it needs.
  await expect(page.locator(".preview .mtg-cost .card-edit-target")).toBeVisible();
  await expect(missing).toHaveText("Needs name, type line");
  await expect(page.locator(".preview .mtg-pt")).toHaveCount(0);
  await page.fill('input[name="name"]', "Bolt");
  await typeLine(page, "Instant");
  await expect(missing).toHaveText("");

  // A creature has power and toughness, another thing to fill in; the shared fields stay.
  await typeLine(page, "Creature");
  await expect(missing).toHaveText("Needs power / toughness");
  await expect(page.locator('input[name="name"]')).toHaveValue("Bolt");
  await fillStat(page, "2/2");
  await expect(missing).toHaveText("");

  // Features combine: a creature planeswalker needs both stats; the box shows the one the type names.
  await typeLine(page, "Creature Planeswalker");
  await expect(missing).toHaveText("Needs loyalty");
  await fillStatField(page, "loyalty", "3");
  await expect(missing).toHaveText("");
  await expect(page.locator(".preview .mtg-loyalty")).toHaveText("3");
  // Planeswalker leaves, and so do its loyalty and its layout; the creature's stat is still there.
  await typeLine(page, "Creature");
  await expect(page.locator(".preview .mtg-loyalty")).toHaveCount(0);
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/lay-modern/);
  await expect(page.locator(".preview .mtg-pt"), "the creature's stat is still there").toHaveText("2/2");

  // Land has no mana cost.
  await fillField(page, "rules_text", "+1: Draw a card");
  await typeLine(page, "Land");
  await expect(page.locator(".preview .mtg-cost")).toHaveCount(0);
  // Not a land again, and the cost is back.
  await typeLine(page, "Instant");
  await expect(page.locator(".preview .mtg-cost")).toHaveCount(1);
  await typeLine(page, "Land");
  await expect(page.locator(".preview .mtg-cost")).toHaveCount(0);
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await page.reload();
  await expect(page.locator('input[name="name"]')).toHaveValue("Bolt");
  await expect(page.locator(".preview .mtg-cost")).toHaveCount(0);
  await expect(page.locator(".preview .mtg-pt"), "a land has no stats either").toHaveCount(0);
});

test("notes say what a card probably still wants, and never stop it", async ({ page }) => {
  await newCard(page);
  const notes = page.locator(".advice");
  await expect(notes, "a blank card has nothing to remark on").toHaveCount(0);
  await typeLine(page, "Creature");
  await expect(notes).toContainText("creature type");
  await expect(notes).toContainText("No mana cost");
  await typeLine(page, "Creature — Elf");
  await expect(notes).not.toContainText("creature type");
  await typeLine(page, "Instant");
  await expect(notes).toContainText("No rules text");
  await fillField(page, "rules_text", "Draw a card.");
  await expect(notes).not.toContainText("No rules text");
  await typeLine(page, "Land");
  await expect(notes, "a land needs neither cost nor rules").toHaveCount(0);
  await expect(page.locator(".save-state")).toHaveText(/Saved|Saving/);
});
