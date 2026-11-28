import { expect, test } from "./fixtures";
import { registerUser } from "./session";
import { expectEditor, typeLine, typePills } from "./cards";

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

const entry = (page) => page.locator('input[name="type-entry"]');
const options = (page) => page.locator(".type-popup .type-option");
const printed = (page) => page.locator(".preview .mtg-type span");

test("one box takes supertypes, types and subtypes, and files each where it goes", async ({ page }) => {
  await newCard(page);
  // Typed out of order: the line is always supertypes, card types, then subtypes.
  await entry(page).fill("elf");
  await entry(page).press("Enter");
  await entry(page).fill("creature");
  await entry(page).press("Enter");
  await entry(page).fill("legendary");
  await entry(page).press("Enter");
  await expect(typePills(page)).toHaveText(["Legendary×", "Creature×", "Elf×"]);
  await expect(printed(page)).toHaveText("Legendary Creature — Elf");
  await expect(page.locator(".pill-supertype")).toHaveText("Legendary×");
  await expect(page.locator(".pill-type")).toHaveText("Creature×");
  await expect(page.locator(".pill-subtype")).toHaveText("Elf×");
});

test("suggestions come from all three parts and a pick goes to its own", async ({ page }) => {
  await newCard(page);
  await entry(page).fill("leg");
  await expect(options(page).first()).toContainText("Legendary");
  await expect(options(page).first()).toContainText("supertype");
  await options(page).first().click();
  await entry(page).fill("art");
  await expect(options(page).first()).toContainText("Artifact");
  await expect(options(page).first()).toContainText("type");
  await options(page).first().click();
  await entry(page).fill("equ");
  await expect(options(page).first()).toContainText("Equipment");
  await expect(options(page).first()).toContainText("subtype");
  await options(page).first().click();
  await expect(printed(page)).toHaveText("Legendary Artifact — Equipment");
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/frame-artifact/);
});

test("subtypes offered follow the chosen type, and skip what is already there", async ({ page }) => {
  await newCard(page);
  await entry(page).fill("artifact ");
  await expect(typePills(page)).toHaveText(["Artifact×"]);
  await entry(page).fill("elf");
  await expect(options(page), "an artifact has no Elf to offer").toHaveCount(0);
  await page.locator(".pill-remove").click();
  await entry(page).fill("creature ");
  await entry(page).fill("angel");
  await entry(page).press("Enter");
  await entry(page).fill("angel");
  await expect(options(page), "Angel is already chosen").toHaveCount(0);
});

test("arrows choose, Enter takes the typed word otherwise, Tab completes the best match", async ({ page }) => {
  await newCard(page);
  await entry(page).fill("creature ");
  await entry(page).fill("el");
  await entry(page).press("ArrowDown");
  await expect(options(page).first()).toHaveAttribute("aria-selected", "true");
  const active = await entry(page).getAttribute("aria-activedescendant");
  expect(active).toBe(await options(page).first().getAttribute("id"));
  await entry(page).press("Escape");
  await expect(options(page)).toHaveCount(0);

  await entry(page).fill("zorbfoo");
  await entry(page).press("Enter");
  await expect(typePills(page).last()).toHaveText("Zorbfoo×");
  await entry(page).fill("dru");
  await entry(page).press("Tab");
  await expect(typePills(page).last()).toHaveText("Druid×");
});

test("a subtype with a space in it stays one pill, and a pasted line is read as a line", async ({ page }) => {
  await newCard(page);
  await typeLine(page, "Creature — Time Lord Wizard");
  await expect(typePills(page)).toHaveText(["Creature×", "Time Lord×", "Wizard×"]);
  await typePills(page).nth(1).getByRole("button").click();
  await expect(printed(page)).toHaveText("Creature — Wizard");
});

test("Backspace in the empty box removes the last pill", async ({ page }) => {
  await newCard(page);
  await typeLine(page, "Legendary Creature — Elf Druid");
  await entry(page).focus();
  await entry(page).press("Backspace");
  await expect(printed(page)).toHaveText("Legendary Creature — Elf");
  await entry(page).press("Backspace");
  await entry(page).press("Backspace");
  await expect(printed(page)).toHaveText("Legendary");
});

test("the type box is a labelled combobox, and the line survives a reload", async ({ page }) => {
  await newCard(page);
  await expect(entry(page)).toHaveAttribute("role", "combobox");
  await expect(page.getByRole("combobox", { name: "Type line" })).toBeVisible();
  await typeLine(page, "Basic Land — Forest");
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/frame-land/);
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect(typePills(page)).toHaveText(["Basic×", "Land×", "Forest×"]);
});

test("typing the type line on the card itself offers completions too", async ({ page }) => {
  await newCard(page);
  const preview = page.locator(".preview");
  await preview.getByRole("button", { name: "Edit type line" }).click();
  const field = preview.getByLabel("Type line", { exact: true });
  await field.pressSequentially("Creature El");
  await expect(options(page).first()).toContainText("subtype");
  const first = (await options(page).first().textContent())!;
  await field.press("Enter");
  // Choosing a subtype with no dash yet adds it.
  await expect(field).toHaveValue(new RegExp(`^Creature — ${first.replace(/subtype$/, "")}`));
  await page.keyboard.press("Escape");
  await expect(typePills(page).first()).toHaveText("Creature×");
});
