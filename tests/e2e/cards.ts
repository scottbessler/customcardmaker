import { expect, type Page } from "@playwright/test";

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

/** Replaces the type line, in the pills box, with a line as typed: `Legendary Creature — Elf Wizard`. */
export async function typeLine(page: Page, line: string): Promise<void> {
  const remove = page.locator(".type-pill .pill-remove");
  // Pills come off one at a time, as a person takes them off: each removal re-renders the rest.
  // oxlint-disable-next-line no-await-in-loop -- order matters
  while (await remove.count()) await remove.first().click();
  const entry = page.locator('input[name="type-entry"]');
  await entry.fill(line);
  await entry.press("Enter");
}

/** The words in the type line's pills, in order. */
export const typePills = (page: Page) => page.locator(".type-pill");
