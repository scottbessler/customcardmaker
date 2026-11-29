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
    // The card's ink against the paper tint each piece of text sits on (the frame's `--box` colour).
    const pairs = await page.evaluate(() => {
      const swatch = document.createElement("span");
      document.body.append(swatch);
      const resolve = (value: string) => {
        swatch.style.color = value.trim();
        return getComputedStyle(swatch).color;
      };
      const rows: { label: string; ink: string; ground: string }[] = [];
      for (const sample of document.querySelectorAll<HTMLElement>(".frame-sample")) {
        const ground = resolve(getComputedStyle(sample.querySelector(".mtg-card")!).getPropertyValue("--box"));
        for (const [part, text, plate] of [["name", ".mtg-title", ".mtg-name"], ["type", ".mtg-type span", ".mtg-type"], ["rules", ".mtg-rules p", ".mtg-box"]]) {
          const ink = sample.querySelector(text);
          if (!ink || !sample.querySelector(plate)) continue;
          rows.push({ label: `${part} on the ${sample.dataset.frame} frame`, ink: getComputedStyle(ink).color, ground });
        }
      }
      swatch.remove();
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
