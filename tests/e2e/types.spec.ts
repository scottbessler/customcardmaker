import { expect, test } from "./fixtures";
import { registerUser } from "./session";
import { chooseTemplate, expectEditor, fillStat, openType, typeLine } from "./cards";

async function newCard(page) {
  await registerUser(page);
  await page.fill('.new-set input[name="name"]', `Types ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`);
  await page.fill('.new-set input[name="code"]', "TYP");
  await page.click(".new-set button");
  await expect(page.locator("h1")).toBeVisible();
  await page.click(".add-card");
  await page.getByRole("button", { name: "Start editing" }).click();
  await expectEditor(page);
  // The type line reads as printed until it is touched; these tests work on it open, as pills.
  await openType(page);
}

const main = (page) => page.locator('.preview input[name="type_main"]');
const sub = (page) => page.locator('.preview input[name="type_sub"]');
const options = (page) => page.locator(".type-popup:popover-open .type-option");
const mainPills = (page) => page.locator(".preview .type-words-main .type-pill");
const subPills = (page) => page.locator(".preview .type-words-sub .type-pill");

test("the type line is pills on the card: card types before the dash, subtypes after", async ({ page }) => {
  await newCard(page);
  await typeLine(page, "Legendary Artifact — Equipment");
  await expect(mainPills(page)).toHaveText(["Legendary×", "Artifact×"]);
  await expect(subPills(page)).toHaveText(["Equipment×"]);
  await expect(page.locator(".pill-supertype")).toHaveText("Legendary×");
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/frame-artifact/);
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/treatment-legendary/);
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  // Not being edited, the line is printed as it is on the card: no pills.
  await expect(page.locator(".preview .mtg-type .type-fields")).toHaveText("Legendary Artifact — Equipment");
  await expect(page.locator(".preview .type-pill")).toHaveCount(0);
  await openType(page);
  await expect(mainPills(page)).toHaveText(["Legendary×", "Artifact×"]);
});

test("a word you type becomes a pill, filed under the part it is", async ({ page }) => {
  await newCard(page);
  // Out of order: the line is always supertypes, card types, then subtypes.
  await main(page).fill("elf");
  await main(page).press("Enter");
  await main(page).fill("creature");
  await main(page).press("Enter");
  await main(page).fill("legendary");
  await main(page).press("Enter");
  await expect(mainPills(page)).toHaveText(["Legendary×", "Creature×"]);
  await expect(subPills(page), "a subtype typed in the card type field goes to the subtypes").toHaveText(["Elf×"]);
  // Several words typed together are several pills; a supertype or card type finished with a space is taken at once.
  await main(page).fill("Basic Land");
  await main(page).press("Enter");
  await expect(mainPills(page), "supertypes come before card types").toHaveText(["Legendary×", "Basic×", "Creature×", "Land×"]);
  await main(page).pressSequentially("snow ");
  await expect(mainPills(page)).toHaveText(["Legendary×", "Basic×", "Snow×", "Creature×", "Land×"]);
  await expect(main(page)).toHaveValue("");
});

test("suggestions are the words of that half, with the kind named, and a pick makes a pill", async ({ page }) => {
  await newCard(page);
  await main(page).pressSequentially("leg");
  await expect(options(page).first()).toContainText("Legendary");
  await expect(options(page).first()).toContainText("supertype");
  await main(page).press("Tab");
  await expect(mainPills(page)).toHaveText(["Legendary×"]);
  await main(page).pressSequentially("cre");
  await expect(options(page).first()).toContainText("Creature");
  await options(page).first().click();
  await expect(mainPills(page)).toHaveText(["Legendary×", "Creature×"]);
  await expect(main(page), "picking keeps the caret in the field").toBeFocused();

  // The card type field never offers a subtype, and the subtype field never a card type.
  await main(page).pressSequentially("elf");
  await expect(options(page)).toHaveCount(0);
  await main(page).fill("");
  await sub(page).pressSequentially("cre");
  await expect(options(page)).toHaveCount(0);
  await sub(page).fill("");
  await sub(page).pressSequentially("elf");
  await expect(options(page).first()).toContainText("Elf");
  await expect(options(page).first()).toContainText("subtype");
});

test("subtypes offered follow the chosen type", async ({ page }) => {
  await newCard(page);
  await typeLine(page, "Artifact");
  await sub(page).pressSequentially("equ");
  await expect(options(page).first()).toHaveText(/Equipment/);
  await sub(page).fill("");
  await sub(page).pressSequentially("elf");
  await expect(options(page), "an artifact has no Elf to offer").toHaveCount(0);
  await sub(page).fill("");
  await typeLine(page, "Creature");
  await sub(page).pressSequentially("an");
  const names = await options(page).allTextContents();
  expect(names.length).toBeGreaterThan(1);
  expect(names[0].toLowerCase().startsWith("an"), "names that start with the query come first").toBe(true);
});

test("arrows choose, Enter and Tab take a suggestion, Escape closes, Backspace takes a pill back", async ({ page }) => {
  await newCard(page);
  await typeLine(page, "Creature");
  await sub(page).pressSequentially("el");
  await expect(options(page).first()).not.toHaveClass(/active/);
  await sub(page).press("ArrowDown");
  await expect(options(page).first()).toHaveClass(/active/);
  await sub(page).press("ArrowDown");
  const second = (await options(page).nth(1).textContent())!.replace(/subtype$/, "");
  await sub(page).press("Enter");
  await expect(subPills(page)).toHaveText([`${second}×`]);

  await sub(page).pressSequentially("dru");
  await sub(page).press("Escape");
  await expect(options(page)).toHaveCount(0);
  await expect(sub(page), "Escape closed the list and kept what was typed").toBeFocused();
  await expect(sub(page)).toHaveValue("dru");
  await sub(page).fill("");
  await sub(page).pressSequentially("dru");
  await sub(page).press("Tab");
  await expect(subPills(page)).toHaveText([`${second}×`, "Druid×"]);
  await sub(page).press("Backspace");
  await expect(subPills(page)).toHaveText([`${second}×`]);
  await sub(page).fill("");
  await main(page).focus();
  await main(page).press("Backspace");
  await expect(mainPills(page)).toHaveCount(0);
});

test("a subtype with a space in it is one pill, and a pill's × takes it away", async ({ page }) => {
  await newCard(page);
  await typeLine(page, "Creature — Time Lord Wizard");
  await expect(subPills(page)).toHaveText(["Time Lord×", "Wizard×"]);
  await subPills(page).first().hover();
  await subPills(page).first().getByRole("button", { name: "Remove Time Lord" }).click();
  await expect(subPills(page)).toHaveText(["Wizard×"]);
  await sub(page).pressSequentially("Time L");
  await expect(options(page).first()).toContainText("Time Lord");
  await sub(page).press("Tab");
  await expect(subPills(page)).toHaveText(["Wizard×", "Time Lord×"]);
});

test("a word nobody listed can still be typed", async ({ page }) => {
  await newCard(page);
  await typeLine(page, "Creature — Zorbfoo");
  await expect(subPills(page)).toHaveText(["Zorbfoo×"]);
  await expect(page.locator(".save-state")).toHaveText("Saved");
});

test("typing Creature turns power and toughness on; taking it away takes them off, and putting it back brings back what was typed", async ({ page }) => {
  await newCard(page);
  const box = page.locator(".preview .mtg-pt");
  await typeLine(page, "Instant");
  await expect(box).toHaveCount(0);
  await main(page).fill("creature");
  await main(page).press("Enter");
  await expect(box).toBeVisible();
  await expect(page.locator(".missing")).toContainText("power / toughness");
  await fillStat(page, "2/2");
  await expect(box).toHaveText("2/2");
  await typeLine(page, "Artifact");
  await expect(box, "no longer a creature, so no power and toughness").toHaveCount(0);
  await typeLine(page, "Creature");
  await expect(box, "what was typed comes back with the type").toHaveText("2/2");
});

test("a stat goes with its type, whether or not it was filled in", async ({ page }) => {
  await newCard(page);
  const box = page.locator(".preview .mtg-pt");
  await typeLine(page, "Creature");
  await expect(box).toBeVisible();
  await typeLine(page, "Instant");
  await expect(box).toHaveCount(0);
  await expect(page.locator(".missing")).not.toContainText("power");
});

test("Vehicle, Planeswalker and Battle each turn their stat on, and Land takes the mana cost away", async ({ page }) => {
  await newCard(page);
  const box = page.locator(".preview .mtg-pt");
  await typeLine(page, "Artifact — Vehicle");
  await expect(box, "a vehicle has power and toughness").toBeVisible();
  await typeLine(page, "Planeswalker");
  await expect(page.locator(".preview .mtg-loyalty")).toBeVisible();
  await typeLine(page, "Battle — Siege");
  await expect(page.locator(".missing")).toContainText("defense");
  await typeLine(page, "Land");
  await expect(page.locator(".preview .mtg-cost"), "a land has no mana cost").toHaveCount(0);
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect(page.locator(".preview .mtg-cost")).toHaveCount(0);
  await expect(page.locator(".missing")).toContainText("name");
});

test("a feature the card's template cannot draw is not turned on by the type", async ({ page }) => {
  await newCard(page);
  await chooseTemplate(page, "saga");
  await typeLine(page, "Creature");
  await expect(page.locator(".preview .mtg-pt"), "a saga has no power and toughness").toHaveCount(0);
});
