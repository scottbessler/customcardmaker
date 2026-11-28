import { expect, test } from "./fixtures";
import { expectEditor, toSet, fillField, fillStat } from "./cards";
import { registerUser } from "./session";

async function newSet(page, code: string) {
  await registerUser(page, "faces");
  await page.fill('.new-set input[name="name"]', "Faces");
  await page.fill('.new-set input[name="code"]', code);
  await page.click(".new-set button");
  await expect(page.locator("h1")).toBeVisible();
}

test("a card can be given a back face, shown beside the front, and keeps both", async ({ page }) => {
  await newSet(page, "DFC");
  await page.click(".add-card");
  await page.getByRole("button", { name: "Start editing" }).click();
  await expectEditor(page);
  await page.fill('input[name="name"]', "Day Side");
  await fillField(page, "mana_cost", "R");
  const faces = page.locator(".preview .mtg-card");
  const front = page.locator('.preview-face[data-face="front"] .mtg-card');
  const back = page.locator('.preview-face[data-face="back"] .mtg-card');
  await expect(faces).toHaveCount(1);
  await expect(page.locator(".preview-face[data-face]")).toHaveCount(0);

  await page.getByRole("button", { name: "Card setup" }).click();
  await page.getByRole("radio", { name: "Double-faced" }).check();
  await page.getByRole("button", { name: "Apply structure" }).click();
  // Both faces are on show at once, side by side, with no turning over.
  await expect(faces).toHaveCount(2);
  const [left, right] = [(await front.boundingBox())!, (await back.boundingBox())!];
  expect(right.x).toBeGreaterThan(left.x + left.width - 1);
  expect(Math.abs(right.y - left.y)).toBeLessThan(2);
  await expect(page.locator(".flip-card")).toHaveCount(0);
  await expect(page.locator(".preview-face.is-current")).toHaveAttribute("data-face", "front");

  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.click(".edit-template");
  await page.check('input[name="feature-power_toughness"]');
  await page.click(".apply-template");
  await expect(page.locator(".preview-face.is-current")).toHaveAttribute("data-face", "back");
  await expect(page.locator(".face-tab.chosen")).toHaveText("Back");
  // The back is a blank card of its own, and keeps the front's colour while it has no cost.
  await expect(back.locator('input[name="name"]')).toHaveValue("");
  await expect(back).toHaveClass(/frame-r/);
  await expect(front.locator('input[name="name"]')).toHaveValue("Day Side");
  await back.getByLabel("Name", { exact: true }).fill("Night Side");
  await back.getByLabel("Name", { exact: true }).press("Enter");
  await fillStat(page, "3/3", back);
  await expect(back.locator('input[name="name"]')).toHaveValue("Night Side");
  await expect(back.locator(".mtg-dfc")).toHaveClass(/dfc-back/);
  await expect(front.locator(".mtg-dfc")).toHaveClass(/dfc-front/);
  await expect(page.locator(".save-state")).toHaveText(/Saved/);

  // Choosing the front's tab, or touching the front itself, moves the form to it.
  await page.click(".face-tab >> text=Front");
  await expect(page.locator(".preview-face.is-current")).toHaveAttribute("data-face", "front");
  // Touching a face's own field, with no click to open it, moves the form to that face.
  await back.getByLabel("Name", { exact: true }).focus();
  await expect(page.locator(".face-tab.chosen")).toHaveText("Back");
  await expect(page.locator(".preview-face.is-current")).toHaveAttribute("data-face", "back");
  await front.getByLabel("Name", { exact: true }).focus();
  await expect(page.locator(".face-tab.chosen")).toHaveText("Front");

  await page.reload();
  await expect(page.locator(".face-tab")).toHaveCount(2);
  await expect(front.locator('input[name="name"]')).toHaveValue("Day Side");
  await expect(back.locator('input[name="name"]')).toHaveValue("Night Side");
  await expect(back.locator('input[name="power"]')).toHaveValue("3");
  await expect(back.locator('input[name="toughness"]')).toHaveValue("3");

  await page.getByRole("button", { name: "Card setup" }).click();
  await page.getByRole("radio", { name: "Standard", exact: true }).first().check();
  const setup = page.getByRole("dialog", { name: "Card setup" });
  await expect(setup.getByRole("status")).toContainText("removes the back face");
  await setup.getByRole("button", { name: "Cancel" }).click();
  await expect(back.locator('input[name="name"]')).toHaveValue("Night Side");
  await page.getByRole("button", { name: "Card setup" }).click();
  await page.getByRole("radio", { name: "Standard", exact: true }).first().check();
  await page.getByRole("button", { name: "Apply structure" }).click();
  await expect(page.locator(".face-tab")).toHaveCount(0);
  await expect(faces).toHaveCount(1);
  await expect(page.locator('.preview input[name="name"]')).toHaveValue("Day Side");
});

test("an imported double-faced card is one card with both faces", async ({ page }) => {
  const xml = `<cockatrice_carddatabase><cards>
<card><name>Day Face</name><text>Flip me.</text><prop><layout>transform</layout><side>front</side><type>Creature — Human</type><manacost>{1}{W}</manacost><pt>1/1</pt></prop><set rarity="rare">DIM</set><related attach="transform">Night Face</related></card>
<card><name>Night Face</name><text>Flipped.</text><prop><layout>transform</layout><side>back</side><type>Creature — Werewolf</type><pt>2/2</pt></prop><set rarity="rare">DIM</set><related attach="transform">Day Face</related></card>
</cards></cockatrice_carddatabase>`;
  await registerUser(page, "dimporter");
  await page.click('a[href="/import"]');
  await page.fill('#import-form input[name="set_code"]', "DIM");
  await page.fill('#import-form input[name="set_name"]', "Two Faced");
  await page.setInputFiles('#import-form input[name="file"]', { name: "c.xml", mimeType: "text/xml", buffer: Buffer.from(xml) });
  await page.uncheck('#import-form input[name="images"]');
  await page.click('#import-form button[type="submit"]');
  await expect(page.locator("#import-preview")).toContainText("1 card would be created");
  await page.click("#import-preview .import-confirm");
  await expect(page.locator("#import-result")).toContainText("Imported 1 card");
  await page.click("#import-result a");
  await expect(page.locator(".card-grid .mtg-card")).toHaveCount(1);
  await page.click(".card-link");
  await expectEditor(page);
  await expect(page.locator('.preview-face[data-face="front"] input[name="name"]')).toHaveValue("Day Face");
  await expect(page.locator('.preview-face[data-face="back"] input[name="name"]')).toHaveValue("Night Face");
  // The back has no cost, so it wears the front's white.
  await expect(page.locator('.preview-face[data-face="back"] .mtg-card')).toHaveClass(/frame-w/);
});

test("a public set's double-faced card can be turned over by a visitor", async ({ page }) => {
  await newSet(page, "PUB");
  await page.click(".add-card");
  await page.getByRole("radio", { name: "Double-faced" }).check();
  await page.getByRole("button", { name: "Start editing" }).click();
  await page.locator('.preview-face[data-face="front"] input[name="name"]').fill("Public Day");
  await page.locator('.preview-face[data-face="back"] input[name="name"]').fill("Public Night");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await toSet(page);
  await page.check('input[name="public"]');
  await expect(page.locator(".public-badge")).toBeVisible();
  await page.click(".public-link");
  await expect(page.locator(".public-card .mtg-title")).toHaveText("Public Day");
  await page.click(".public-card .flip-card");
  await expect(page.locator(".public-card .mtg-title")).toHaveText("Public Night");
});
