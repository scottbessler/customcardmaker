import { expect, test } from "./fixtures";

const FRAMES = ["w", "u", "b", "r", "g", "gold", "artifact", "land", "colorless"];

/** WCAG relative luminance of an `rgb(r, g, b)` / `rgba(...)` string. */
function luminance(css: string): number {
  // Translucent plates compute to `color(srgb 0.98 0.97 0.92 / 0.88)`, on a 0-1 scale.
  const scale = css.startsWith("color(") ? 1 : 255;
  const [r, g, b] = css
    .replace(/\/.*$/, "")
    .match(/[\d.]+/g)!
    .slice(0, 3)
    .map((value) => {
      const c = Number(value) / scale;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].toSorted((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

test.describe("the standard look", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/dev/frames");
    await expect(page.locator(".frame-sample .mtg-card")).toHaveCount(FRAMES.length);
    await page.evaluate(() => document.fonts.ready);
  });

  test("every frame has a sample, and each is chosen by the card, not hard-coded", async ({ page }) => {
    await Promise.all(
      FRAMES.map((frame) => expect(page.locator(`.frame-sample[data-frame="${frame}"] .mtg-card.frame-${frame}`)).toHaveCount(1)),
    );
  });

  test("text stays legible on every plate and text box", async ({ page }) => {
    // The card's ink against the picture each piece of text sits on: the average of the part of the
    // frame's texture its plate shows, read off the picture itself.
    const pairs = await page.evaluate(async () => {
      const canvases = new Map<string, Promise<CanvasRenderingContext2D>>();
      const texture = (url: string) => {
        if (!canvases.has(url)) {
          canvases.set(url, (async () => {
            const image = new Image();
            image.src = url;
            await image.decode();
            const canvas = document.createElement("canvas");
            canvas.width = image.naturalWidth;
            canvas.height = image.naturalHeight;
            const context = canvas.getContext("2d", { willReadFrequently: true })!;
            context.drawImage(image, 0, 0);
            return context;
          })());
        }
        return canvases.get(url)!;
      };
      const rows: { label: string; ink: string; ground: string }[] = [];
      for (const sample of document.querySelectorAll<HTMLElement>(".frame-sample")) {
        const frame = sample.querySelector(".mtg-frame")!.getBoundingClientRect();
        const url = getComputedStyle(sample.querySelector(".mtg-card")!).getPropertyValue("--nx-text").match(/url\(["']?([^"')]+)/)![1];
        const context = await texture(url); // eslint-disable-line no-await-in-loop
        const scale = context.canvas.width / frame.width;
        for (const [part, text, ground] of [["name", ".mtg-title", ".mtg-name"], ["type", ".mtg-type span", ".mtg-type"], ["rules", ".mtg-rules p", ".mtg-box"]]) {
          const ink = sample.querySelector(text);
          const plate = sample.querySelector(ground);
          if (!ink || !plate) continue;
          const box = plate.getBoundingClientRect();
          const [x, y, w, h] = [(box.x - frame.x) * scale, (box.y - frame.y) * scale, box.width * scale, box.height * scale].map(Math.round);
          const data = context.getImageData(x, y, Math.max(1, w), Math.max(1, h)).data;
          const sum = [0, 0, 0];
          for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c += 1) sum[c] += data[i + c];
          const n = data.length / 4;
          rows.push({ label: `${part} on the ${sample.dataset.frame} frame`, ink: getComputedStyle(ink).color, ground: `rgb(${sum.map((v) => Math.round(v / n)).join(",")})` });
        }
      }
      return rows;
    });
    expect(pairs.length).toBeGreaterThanOrEqual(FRAMES.length * 3 - 1);
    for (const { label, ink, ground } of pairs) {
      expect(contrast(ink, ground), label).toBeGreaterThanOrEqual(7);
    }
  });

  test("the collector line is clear of the P/T box, and sits on the border", async ({ page }) => {
    const overlaps = await page.evaluate(() =>
      [...document.querySelectorAll(".frame-sample")].flatMap((sample) => {
        const frame = sample.querySelector(".mtg-frame")!.getBoundingClientRect();
        const foot = sample.querySelector(".mtg-foot")!.getBoundingClientRect();
        const pt = sample.querySelector(".mtg-pt")?.getBoundingClientRect();
        const problems: string[] = [];
        if (foot.top < frame.bottom - 0.5) problems.push(`${(sample as HTMLElement).dataset.frame}: footer inside the frame`);
        if (pt && foot.right > pt.left && foot.bottom > pt.top) problems.push(`${(sample as HTMLElement).dataset.frame}: footer under the P/T box`);
        return problems;
      }),
    );
    expect(overlaps).toEqual([]);
  });

});
