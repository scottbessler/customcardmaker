import { expect, type Locator, type Page } from "@playwright/test";

/** The editor for one card is open: its own page, with the card drawn and its form. */
export async function expectEditor(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/sets\/[^/]+\/cards\/[^/]+$/);
  await expect(page.locator(".creator")).toBeVisible();
}

/**
 * Adds a card from the set page, choosing nothing in Card setup, and lands in its editor.
 * From an editor it first goes back to the set, since cards are added there.
 */
export async function addCard(page: Page): Promise<void> {
  if (!(await page.locator(".add-card").count())) await page.locator(".back-to-set").click();
  await page.click(".add-card");
  await page.getByRole("button", { name: "Start editing" }).click();
  await expectEditor(page);
}

/** Back to the set's own page, where its cards are listed and its settings are. */
export async function toSet(page: Page): Promise<void> {
  await page.locator(".back-to-set").click();
  await expect(page.locator(".set-page")).toBeVisible();
}

/** The cards on the set page, in order. */
export const gridCards = (page: Page) => page.locator(".card-grid .mtg-card");

/**
 * Opens a field that swaps in for its rendered text (the mana cost, the rules and flavor text)
 * by clicking where it is printed, and returns the input. One that is always an input (the name,
 * the stats, the artist) is just found. `within` picks a face when both are on show.
 */
export async function openField(page: Page, name: string, within: Locator = page.locator(".preview")): Promise<Locator> {
  const input = within.locator(`input[name="${name}"], textarea[name="${name}"]`).first();
  if (!(await input.count())) {
    const printed = name === "mana_cost" ? ".mtg-cost .card-edit-target" : ".mtg-box .card-edit-target";
    await within.locator(printed).first().click();
  }
  return input;
}

/** Types into a field on the card, opening it first if it swaps in, and leaves it. */
export async function fillField(page: Page, name: string, value: string, within?: Locator): Promise<void> {
  await (await openField(page, name, within)).fill(value);
  // Clicking away puts the printed text back, symbols drawn, as it is for anyone who has finished typing.
  await page.locator(".crumb-where").click();
}

/** Opens a stat (power and toughness, loyalty, defense) by clicking where it is printed. */
async function openStat(within: Locator, box = ".mtg-pt"): Promise<void> {
  if (!(await within.locator(`${box} input`).count())) await within.locator(`${box} .card-edit-target`).first().click();
}

/** Power and toughness from `2/3`, into the two fields they are, and leaves them. */
export async function fillStat(page: Page, value: string, within: Locator = page.locator(".preview")): Promise<void> {
  const [power, toughness = ""] = value.split("/");
  await openStat(within, ".mtg-pt:not(.mtg-loyalty)");
  await within.locator('input[name="power"]').fill(power);
  await within.locator('input[name="toughness"]').fill(toughness);
  await page.locator(".crumb-where").click();
}

/** A stat that is one field (loyalty, defense), and leaves it. */
export async function fillStatField(page: Page, name: string, value: string, within: Locator = page.locator(".preview")): Promise<void> {
  await openStat(within, name === "loyalty" ? ".mtg-loyalty" : ".mtg-pt");
  await within.locator(`input[name="${name}"]`).fill(value);
  await page.locator(".crumb-where").click();
}

/** Opens the type line, as pills, by clicking where it is printed. */
export async function openType(page: Page, within: Locator = page.locator(".preview")): Promise<void> {
  if (!(await within.locator('input[name="type_main"]').count())) await within.locator(".mtg-type .card-edit-target").first().click();
}

/** The words on the type line, as pills, in order. */
export const typePills = (page: Page, within: Locator = page.locator(".preview")) => within.locator(".type-pill");

/**
 * Replaces the type line with a line as typed: `Legendary Creature — Elf Wizard`. The old words
 * come off as a person takes them off, and the new line is entered in the first field, which
 * reads it as a line and files each word where it belongs.
 */
export async function typeLine(page: Page, line: string, within: Locator = page.locator(".preview")): Promise<void> {
  await openType(page, within);
  const remove = within.locator(".type-pill .pill-remove");
  // Each removal re-renders the rest, so they come off one at a time.
  // oxlint-disable-next-line no-await-in-loop -- order matters
  while (await remove.count()) await remove.first().evaluate((button: HTMLElement) => button.click());
  const main = within.locator('input[name="type_main"]');
  await main.fill(line);
  await main.press("Enter");
}

/** Card setup: open it, press the template with this id, and apply. */
export async function chooseTemplate(page: Page, id: string): Promise<void> {
  await page.click(".edit-structure");
  await page.locator(`.look-option:has(input[value="${id}"])`).click();
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page.locator(".structure-dialog[open]")).toHaveCount(0);
}
