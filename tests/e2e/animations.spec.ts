import { test, expect, Page } from "@playwright/test";

const BASE = "http://localhost:3000";

function opacity(page: Page, selector: string) {
  return page.evaluate(
    (s) => getComputedStyle(document.querySelector(s)!).opacity,
    selector
  );
}

test("framer motion loads and hero staggers in", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE);

  await page.waitForFunction(() => !!(window as any).Motion);
  // hero children were hidden then animated back to full opacity
  await expect
    .poll(() => opacity(page, ".hero-badge"), { timeout: 5000 })
    .toBe("1");
  await expect.poll(() => opacity(page, ".hero-stats")).toBe("1");
  expect(errors).toEqual([]);
});

test("cards below the fold fade in on scroll, tilt transform survives", async ({ page }) => {
  await page.goto(BASE);
  await page.waitForFunction(() => !!(window as any).Motion);

  const firstCard = page.locator(".grid3 .card").first();
  await firstCard.scrollIntoViewIfNeeded();
  await expect.poll(() => opacity(page, ".grid3 .card")).toBe("1");
  // tilt cards must keep their perspective transform (no inline translateY override)
  const transform = await firstCard.evaluate((el) => el.style.transform);
  expect(transform).not.toMatch(/translateY/);
});

test("reveals also fire on hash-routed pages", async ({ page }) => {
  await page.goto(BASE + "/#/pricing");
  await page.waitForFunction(() => !!(window as any).Motion);
  await expect.poll(() => opacity(page, ".tier.featured")).toBe("1");
  await expect.poll(() => opacity(page, '[data-page="pricing"] .page-head')).toBe("1");
});

test("interactive elements scale on hover", async ({ page }) => {
  await page.goto(BASE);
  await page.waitForFunction(() => !!(window as any).Motion);
  const btn = page.locator(".btn-primary");
  await expect.poll(() => opacity(page, ".hero-ctas")).toBe("1");

  await btn.hover();
  await expect
    .poll(() =>
      btn.evaluate((el) => {
        const m = getComputedStyle(el).transform;
        return m === "none" ? 1 : parseFloat(m.split("(")[1]);
      })
    )
    .toBeGreaterThan(1.02);
});

test("scroll progress bar tracks page scroll", async ({ page }) => {
  await page.goto(BASE);
  await page.waitForFunction(() => !!document.getElementById("scroll-progress"));
  const scaleOf = () =>
    page.evaluate(() => {
      const t = getComputedStyle(document.getElementById("scroll-progress")!).transform;
      return t === "none" ? 0 : parseFloat(t.split("(")[1]);
    });
  expect(await scaleOf()).toBeLessThan(0.05);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(scaleOf).toBeGreaterThan(0.9);
});

test("hero stats count up to their real values", async ({ page }) => {
  await page.goto(BASE);
  await page.waitForFunction(() => !!(window as any).Motion);
  const nums = page.locator(".hero-stats .num");
  await expect(nums.nth(0)).toHaveText("10×", { timeout: 5000 });
  await expect(nums.nth(1)).toHaveText("99.9%");
  await expect(nums.nth(2)).toHaveText("24/7");
});

test("terminal lines replay sequentially on scroll", async ({ page }) => {
  await page.goto(BASE);
  await page.waitForFunction(() => !!(window as any).Motion);
  const lastLine = page.locator(".terminal > div:not(.term-dots)").last();
  await lastLine.scrollIntoViewIfNeeded();
  await expect
    .poll(() => lastLine.evaluate((el) => getComputedStyle(el).opacity), { timeout: 8000 })
    .toBe("1");
});

test("magnetic CTA translates toward the cursor and springs back", async ({ page }) => {
  await page.goto(BASE);
  await page.waitForFunction(() => !!(window as any).Motion);
  await expect.poll(() => opacity(page, ".hero-ctas")).toBe("1");
  const btn = page.locator(".btn-primary");
  const box = (await btn.boundingBox())!;
  // hover off-center → transform should include a translateX pull
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.8);
  await expect
    .poll(() => btn.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).e))
    .toBeGreaterThan(2);
  await page.mouse.move(10, 10);
  await expect
    .poll(() => btn.evaluate((el) => Math.abs(new DOMMatrix(getComputedStyle(el).transform).e)))
    .toBeLessThan(1);
});

test("featured pricing tier border beam orbits continuously", async ({ page }) => {
  await page.goto(BASE + "/#/pricing");
  await page.waitForFunction(() => !!(window as any).Motion);
  const card = page.locator(".tier.featured");
  await expect(card).toHaveClass(/beam/);
  const angle = () =>
    card.evaluate((el) => parseFloat(el.style.getPropertyValue("--beam")) || 0);
  const first = await angle();
  await expect.poll(angle).not.toBe(first); // the beam keeps moving
});

test("reduced motion leaves everything visible with no animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(BASE);
  await expect(page.locator(".hero-badge")).toBeVisible();
  expect(await opacity(page, ".hero-badge")).toBe("1");
  expect(await opacity(page, ".section-head")).toBe("1");
  // no decorative chrome under reduced motion
  expect(await page.locator("#scroll-progress").count()).toBe(0);
});
