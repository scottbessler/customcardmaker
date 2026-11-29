import { expect, test } from "./fixtures";
import { registerUser } from "./session";
import { typeLine, fillField } from "./cards";

/**
 * A stand-in for an MTG Nexus render: a 400x560 card with its plates, art and printed words in
 * the places a real one keeps them (measured off real exports), so the overlay has something
 * to hide and a place to be wrong about.
 */
async function nexusLikeScan(page): Promise<Buffer> {
  await page.setContent(`<body style="margin:0;background:#000"><div id="scan" style="position:relative;width:400px;height:560px;background:#0b0b0b;font:20px serif;color:#111">
    <div style="position:absolute;left:20px;top:25px;width:360px;height:38px;background:#e9e3d0;border-radius:10px;line-height:38px;padding-left:14px;box-sizing:border-box">PRINTED NAME</div>
    <div style="position:absolute;left:31px;top:62px;width:338px;height:248px;background:#5b7a52"></div>
    <div style="position:absolute;left:20px;top:312px;width:360px;height:36px;background:#e9e3d0;border-radius:10px;line-height:36px;padding-left:14px;box-sizing:border-box">PRINTED TYPE LINE</div>
    <div style="position:absolute;left:28px;top:349px;width:344px;height:151px;background:#f3eedf;padding:14px;box-sizing:border-box">printed rules words<br>more printed words</div>
    <div style="position:absolute;left:314px;top:500px;width:64px;height:34px;background:#e9e3d0;line-height:34px;text-align:center">9/9</div>
  </div></body>`);
  return page.locator("#scan").screenshot();
}

test("a whole-card picture keeps its aspect ratio, with our text laid over it", async ({ page }) => {
  const scan = await nexusLikeScan(page);
  await registerUser(page, "scanner");
  await page.fill('.new-set input[name="name"]', "Scans");
  await page.fill('.new-set input[name="code"]', "SCN");
  await page.click(".new-set button");
  await expect(page.locator("h1")).toBeVisible();
  await page.click(".add-card");
  await page.getByRole("button", { name: "Start editing" }).click();
  await page.fill('input[name="name"]', "Overlaid Name");
  await fillField(page, "mana_cost", "{1}{W}");
  await typeLine(page, "Creature — Human Knight");
  await fillField(page, "rules_text", "Vigilance\n{2}{B}: Draw a card.");

  const preview = page.locator(".preview .mtg-card");
  await page.click(".preview .card-art-control");
  await page.setInputFiles('input[name="art"]', { name: "scan.png", mimeType: "image/png", buffer: scan });
  await expect(page.locator(".art-thumb")).toHaveCSS("background-image", /api\/art/);
  // Used as art first: the picture sits in the art box.
  await expect(preview).not.toHaveClass(/art-card/);
  await expect(preview.locator(".mtg-art")).toHaveCSS("background-size", "cover");

  await page.getByRole("checkbox", { name: "Full Art", exact: true }).check();
  await expect(preview).toHaveClass(/art-card/);
  await expect(preview).toHaveCSS("background-size", "contain");
  await expect(page.locator(".art-thumb")).toHaveCSS("background-size", "contain");
  await page.getByRole("slider", { name: "Zoom" }).press("End");
  await page.getByRole("slider", { name: "Horizontal" }).press("ArrowLeft");
  await page.getByRole("slider", { name: "Vertical" }).press("ArrowRight");
  await Promise.all([preview, page.locator(".art-thumb")].map(async (art) => {
    await expect(art).toHaveCSS("background-position", "49% 51%");
    expect(await art.evaluate((el) => getComputedStyle(el, "::before").transform)).toBe("matrix(3, 0, 0, 3, 0, 0)");
  }));
  const relativeSize = await preview.locator(".mtg-rules .mana").first().evaluate((symbol) =>
    parseFloat(getComputedStyle(symbol).fontSize) / parseFloat(getComputedStyle(symbol.parentElement!).fontSize),
  );
  expect(relativeSize).toBeCloseTo(0.86, 2);
  await expect(preview.locator('input[name="name"]')).toHaveValue("Overlaid Name");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);

  await page.reload();
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/art-card/);


  // Our plates against the printed ones, measured from the card's own corner: where the
  // page happens to sit when it is read must not move them.
  await page.evaluate(() => document.fonts.ready);
  const overlay = await page.evaluate(() => {
    const card = document.querySelector(".preview .mtg-card")!.getBoundingClientRect();
    const of = (selector: string) => {
      const box = document.querySelector(selector)!.getBoundingClientRect();
      return {
        x: Math.round(box.x - card.x),
        y: Math.round(box.y - card.y),
        width: Math.round(box.width),
        height: Math.round(box.height),
      };
    };
    return {
      card: { width: Math.round(card.width), height: Math.round(card.height) },
      name: of(".preview .mtg-name"),
      type: of(".preview .mtg-type"),
      box: of(".preview .mtg-box"),
    };
  });
  // Plates run in order down the card, each inside it and the name above the type above the text.
  for (const part of [overlay.name, overlay.type, overlay.box]) {
    expect(part.x).toBeGreaterThanOrEqual(0);
    expect(part.x + part.width).toBeLessThanOrEqual(overlay.card.width);
    expect(part.y + part.height).toBeLessThanOrEqual(overlay.card.height);
  }
  expect(overlay.name.y + overlay.name.height).toBeLessThanOrEqual(overlay.type.y);
  expect(overlay.type.y + overlay.type.height).toBeLessThanOrEqual(overlay.box.y + 1);

  // Or keep what the picture says: none of ours is drawn.
  await page.click(".preview .card-art-control");
  await expect(page.getByRole("slider", { name: "Zoom" })).toHaveValue("300");
  await expect(preview).toHaveCSS("background-position", "49% 51%");
  await page.getByRole("button", { name: "Reset crop" }).click();
  await expect(preview).not.toHaveClass(/art-zoomed/);
  await page.check('input[name="keep_printed_text"]');
  await expect(page.locator(".preview .mtg-card")).toHaveClass(/art-card-plain/);
  await expect(page.locator(".preview .mtg-frame")).toBeHidden();
  await page.uncheck('input[name="keep_printed_text"]');
  await expect(page.locator(".preview .mtg-frame")).toBeVisible();

  // Taking the picture away takes the flags with it.
  await page.click(".remove-art");
  await expect(page.locator(".preview .mtg-card")).not.toHaveClass(/art-card/);
  await expect(page.locator('input[name="art_is_card"]')).toHaveCount(0);
});
