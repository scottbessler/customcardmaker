import { expect, test } from "./fixtures";
import { registerUser } from "./session";
import { expectEditor, typeLine } from "./cards";

async function newCard(page) {
  await registerUser(page);
  await page.fill('.new-set input[name="name"]', `Types ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`);
  await page.fill('.new-set input[name="code"]', "TYP");
  await page.click(".new-set button");
  await expect(page.locator("h1")).toBeVisible();
  await page.click(".add-card");
  await page.getByRole("button", { name: "Start editing" }).click();
  await expectEditor(page);
}

const main = (page) => page.locator('.preview input[name="type_main"]');
const sub = (page) => page.locator('.preview input[name="type_sub"]');
const options = (page) => page.locator(".type-popup:popover-open .type-option");

test("the type line is two fields on the card, card types and subtypes either side of a dash", async ({ page }) => {
  await newCard(page);
  await expect(main(page)).toHaveAttribute("placeholder", "Card type");
  await expect(sub(page)).toHaveAttribute("placeholder", "Subtype");
  await typeLine(page, "Legendary Artifact — Equipment");
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/frame-artifact/);
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/treatment-legendary/);
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect(main(page)).toHaveValue("Legendary Artifact");
  await expect(sub(page)).toHaveValue("Equipment");
  // With no subtype the line has no dash.
  await sub(page).fill("");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect(main(page)).toHaveValue("Legendary Artifact");
  await expect(sub(page)).toHaveValue("");
});

test("each field offers its own kind of word, with the kind named", async ({ page }) => {
  await newCard(page);
  await main(page).pressSequentially("leg");
  await expect(options(page).first()).toContainText("Legendary");
  await expect(options(page).first()).toContainText("supertype");
  await main(page).press("Enter");
  await expect(main(page)).toHaveValue("Legendary ");
  await main(page).pressSequentially("cre");
  await expect(options(page).first()).toContainText("Creature");
  await expect(options(page).first()).toContainText("type");
  await options(page).first().click();
  await expect(main(page)).toHaveValue("Legendary Creature ");
  await expect(main(page), "picking keeps the caret in the field").toBeFocused();

  // The card type field never offers a subtype, and the subtype field never a card type.
  await main(page).pressSequentially("elf");
  await expect(options(page)).toHaveCount(0);
  await main(page).fill("Legendary Creature");
  await sub(page).pressSequentially("cre");
  await expect(options(page)).toHaveCount(0);
  await sub(page).fill("");
  await sub(page).pressSequentially("elf");
  await expect(options(page).first()).toContainText("Elf");
  await expect(options(page).first()).toContainText("subtype");
});

test("subtypes offered follow the chosen type", async ({ page }) => {
  await newCard(page);
  await main(page).fill("Artifact");
  await sub(page).pressSequentially("equ");
  await expect(options(page).first()).toHaveText(/Equipment/);
  await sub(page).fill("");
  await sub(page).pressSequentially("elf");
  await expect(options(page), "an artifact has no Elf to offer").toHaveCount(0);
  await main(page).fill("Creature");
  await sub(page).fill("");
  await sub(page).pressSequentially("an");
  const names = await options(page).allTextContents();
  expect(names.length).toBeGreaterThan(1);
  expect(names[0].toLowerCase().startsWith("an"), "names that start with the query come first").toBe(true);
});

test("arrows choose, Tab and Enter take the highlighted word, Escape closes", async ({ page }) => {
  await newCard(page);
  await main(page).fill("Creature");
  await sub(page).pressSequentially("el");
  await expect(options(page).first()).toHaveClass(/active/);
  await sub(page).press("ArrowDown");
  const second = (await options(page).nth(1).textContent())!.replace(/subtype$/, "");
  await expect(options(page).nth(1)).toHaveClass(/active/);
  await sub(page).press("Enter");
  await expect(sub(page)).toHaveValue(second);

  await sub(page).fill("");
  await sub(page).pressSequentially("dru");
  await sub(page).press("Escape");
  await expect(options(page)).toHaveCount(0);
  await sub(page).press("Tab");
  await expect(sub(page)).toHaveValue("dru");
});

test("a subtype with a space in it is completed as one", async ({ page }) => {
  await newCard(page);
  await main(page).fill("Creature");
  await sub(page).pressSequentially("Time L");
  await expect(options(page).first()).toContainText("Time Lord");
  await sub(page).press("Enter");
  await expect(sub(page)).toHaveValue("Time Lord");
});

test("a word nobody listed can still be typed", async ({ page }) => {
  await newCard(page);
  await typeLine(page, "Creature — Zorbfoo");
  await expect(sub(page)).toHaveValue("Zorbfoo");
  await expect(page.locator(".save-state")).toHaveText("Saved");
});
