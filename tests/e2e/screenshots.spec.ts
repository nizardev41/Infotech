import { test } from "@playwright/test";

// Visual evidence capture — writes screenshots to test-results/screens/.
test.use({ viewport: { width: 1440, height: 900 } });

for (const [name, hash] of [
  ["home", ""],
  ["platform", "#/platform"],
  ["pricing", "#/pricing"],
  ["contact", "#/contact"]
] as const) {
  test(`screenshot ${name}`, async ({ page }) => {
    await page.goto("http://localhost:3000/" + hash);
    await page.waitForTimeout(name === "home" ? 1500 : 300);
    if (name === "platform") {
      await page.locator(".service-card").first().hover();
      await page.waitForTimeout(400);
    }
    await page.screenshot({
      path: `test-results/screens/${name}.png`,
      fullPage: name !== "home"
    });
  });
}
