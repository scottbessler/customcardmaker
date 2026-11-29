import { expect, test } from "./fixtures";
import { registerUser } from "./session";

async function openCard(page, layout = {}) {
  await registerUser(page);
  const set = await (await page.request.post("/api/sets", { data: { name: "AI tools", code: "AIT" } })).json();
  const card = await (await page.request.post(`/api/sets/${set.id}/cards`, { data: { name: "Draft", rules_text: "{T}: draw a card", ...layout } })).json();
  await page.goto(`/sets/${set.id}/cards/${card.id}`);
}

test("rules cleanup previews wording and only applies it when accepted", async ({ page }) => {
  await openCard(page);
  const rules = page.locator(".preview .mtg-rules");
  const suggest = page.getByRole("button", { name: "Suggest cleanup" });
  const actions = page.locator(".tool-buttons");
  await expect(actions.getByRole("button")).toHaveCount(5);
  const boxes = await actions.getByRole("button").evaluateAll((buttons) =>
    buttons.map((button) => ({ width: button.getBoundingClientRect().width, top: button.getBoundingClientRect().top })));
  const room = (await actions.boundingBox())!.width;
  const widths = boxes.map(({ width }) => width);
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(0.1);
  const rows = new Set(boxes.map(({ top }) => top)).size;
  if (room >= 632) expect(rows).toBe(1);
  else expect(rows).toBeGreaterThan(1);
  await suggest.click();
  const review = page.locator(".ai-review");
  await expect(review).toContainText("{T}: Draw a card.");
  await expect(rules).toHaveText(": draw a card");

  await review.getByRole("button", { name: "Discard" }).click();
  await expect(rules).toHaveText(": draw a card");
  await suggest.click();
  await review.getByRole("button", { name: "Apply wording" }).click();
  await expect(rules).toHaveText(": Draw a card.");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect(rules).toHaveText(": Draw a card.");
});

test("cleanup rejects a suggestion that changes a symbol after inline editing", async ({ page }) => {
  await openCard(page);
  const preview = page.locator(".preview");
  await preview.getByRole("button", { name: "Edit rules text and flavor text" }).click();
  await preview.getByLabel("Rules text", { exact: true }).fill("{T}: add mana");
  await page.locator(".crumb-where").click();
  await page.getByRole("button", { name: "Suggest cleanup" }).click();
  await expect(page.locator(".ai-tool").getByRole("status")).toHaveText("The AI returned a suggestion that could not be used.");
  await expect(page.locator(".preview .mtg-rules")).toHaveText(": add mana");
});

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("extended artwork is reviewed before it replaces the original", async ({ page, browser }) => {
  await openCard(page);
  await page.locator(".preview .card-art-control").click();
  await page.setInputFiles('input[name="art"]', { name: "art.png", mimeType: "image/png", buffer: PNG });
  const preview = page.locator(".preview .mtg-art");
  await expect(preview).toHaveCSS("background-image", /api\/art/);
  const original = (await preview.getAttribute("style"))!.match(/\/api\/art\/[0-9a-f-]+/)![0];
  const [request] = await Promise.all([
    page.waitForRequest((entry) => entry.url().endsWith("/api/ai/extend-art")),
    page.getByRole("button", { name: "Extend background" }).click(),
  ]);
  expect(request.postDataJSON()).toMatchObject({ aspect: "3:4" });
  const room = page.getByRole("img", { name: "Room to reframe" });
  await expect(room).toBeVisible();
  const proposed = page.getByRole("img", { name: "Full-art card composition" });
  await expect(proposed).toBeVisible();
  const replacement = (await proposed.getAttribute("src"))!;
  expect(replacement).not.toBe(original);
  expect(replacement).not.toBe(await room.getAttribute("src"));
  await expect(preview).toHaveCSS("background-image", new RegExp(original));
  await page.getByRole("button", { name: "Use full-art card composition" }).click();
  await expect(preview).toHaveCSS("background-image", new RegExp(replacement));
  expect((await page.request.get(original)).ok()).toBe(true);

  const other = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const visitor = await other.newPage();
    await registerUser(visitor, "other");
    const denied = await visitor.request.post("/api/ai/extend-art", { data: { id: original.split("/").at(-1), aspect: "16:9" } });
    expect(denied.status()).toBe(404);
  } finally {
    await other.close();
  }
});

test("background extension uses a full-card landscape aspect on a wide face", async ({ page }) => {
  await openCard(page, { template: "landscape", half: { name: "Other half" } });
  await page.locator(".preview").getByRole("button", { name: "Edit card art", exact: true }).click();
  await page.setInputFiles('input[name="art"]', { name: "art.png", mimeType: "image/png", buffer: PNG });
  const [request] = await Promise.all([
    page.waitForRequest((entry) => entry.url().endsWith("/api/ai/extend-art")),
    page.getByRole("button", { name: "Extend background" }).click(),
  ]);
  expect(request.postDataJSON()).toMatchObject({ aspect: "4:3" });
  const room = page.getByRole("img", { name: "Room to reframe" });
  await expect(room).toBeVisible();
  const replacement = (await room.getAttribute("src"))!;
  await page.getByRole("button", { name: "Use room to reframe" }).click();
  await expect(page.locator(".preview .mtg-art").first()).toHaveCSS("background-image", new RegExp(replacement));
});
