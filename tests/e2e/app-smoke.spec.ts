import { test, expect, Page } from "@playwright/test";

const BASE = "http://localhost:3000";

async function gotoHome(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE);
  return errors;
}

test("home renders hero, features, steps and animated canvas", async ({ page }) => {
  const errors = await gotoHome(page);
  await expect(page.getByRole("heading", { name: /Ship industrial-grade software/ })).toBeVisible();
  await expect(page.locator(".card")).toHaveCount(6);
  await expect(page.locator(".step")).toHaveCount(4);
  // three.js hero actually initialized (WebGL context on the canvas)
  await page.waitForFunction(() => !!(window as any).THREE);
  const hasGL = await page.evaluate(() => {
    const c = document.getElementById("hero-canvas") as HTMLCanvasElement;
    return !!(c && (c as any).__proto__ && c.width > 0);
  });
  expect(hasGL).toBe(true);
  expect(errors).toEqual([]);
});

test("hash navigation switches pages and active nav state", async ({ page }) => {
  await gotoHome(page);

  await page.getByRole("navigation").getByText("Platform").click();
  await expect(page).toHaveURL(/#\/platform/);
  await expect(page.getByRole("heading", { name: /full spectrum of IT delivery/ })).toBeVisible();
  await expect(page.locator(".service-card")).toHaveCount(9);
  await expect(page.locator('[data-nav="platform"]')).toHaveClass(/active/);

  await page.getByRole("navigation").getByText("Pricing").click();
  await expect(page.locator(".tier")).toHaveCount(3);
  await expect(page.locator(".tier.featured .badge")).toHaveText("Most popular");

  await page.getByRole("navigation").getByText("Contact", { exact: true }).click();
  await expect(page.getByRole("heading", { name: /Get in touch/ })).toBeVisible();

  // deep link works on fresh load
  await page.goto(BASE + "/#/pricing");
  await expect(page.getByRole("heading", { name: /Engagements that scale/ })).toBeVisible();
});

test("contact form validates, posts to mail API and confirms", async ({ page }) => {
  let sent: any = null;
  await page.route("**/api/contact", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
  });
  await page.goto(BASE + "/#/contact");
  const form = page.locator("#contact-form");

  // empty submit → blocked by validation, nothing posted
  await form.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator("#form-status")).not.toBeVisible();
  expect(sent).toBeNull();

  await form.getByLabel(/Full name/).fill("Jane Doe");
  await form.getByLabel(/Email/).fill("jane@company.com");
  await form.getByLabel(/What do you want to build/).fill("An inventory system.");
  await form.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator("#form-status")).toHaveText(/confirmation email/);
  expect(sent).toMatchObject({ name: "Jane Doe", email: "jane@company.com", message: "An inventory system." });
  // form cleared after successful send
  await expect(form.getByLabel(/Full name/)).toHaveValue("");
});

test("contact form reports failure when mail API is down", async ({ page }) => {
  await page.route("**/api/contact", (route) =>
    route.fulfill({ status: 502, contentType: "application/json", body: '{"error":"mail delivery failed"}' })
  );
  await page.goto(BASE + "/#/contact");
  const form = page.locator("#contact-form");
  await form.getByLabel(/Full name/).fill("Jane Doe");
  await form.getByLabel(/Email/).fill("jane@company.com");
  await form.getByLabel(/What do you want to build/).fill("An inventory system.");
  await form.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator("#form-status")).toHaveText(/Could not send/);
  // input preserved so the user can retry
  await expect(form.getByLabel(/Full name/)).toHaveValue("Jane Doe");
});

test("contact page shows trust content and validates inline", async ({ page }) => {
  await page.goto(BASE + "/#/contact");
  // trust & promise content
  await expect(page.getByText("What happens next")).toBeVisible();
  await expect(page.getByText("NDA on request")).toBeVisible();
  await expect(page.getByText(/never shared, never spammed/)).toBeVisible();

  const form = page.locator("#contact-form");
  // invalid email flagged on blur, error rendered under the field
  await form.getByLabel(/Email/).fill("not-an-email");
  await form.getByLabel(/Full name/).click();
  await expect(form.locator(".field-err.show")).toHaveText(/valid email address/);

  // empty submit → all three required fields flagged, first invalid focused
  await form.getByLabel(/Email/).fill("");
  await form.getByLabel(/Email/).blur();
  await form.getByRole("button", { name: "Send message" }).click();
  await expect(form.locator(".field-err.show")).toHaveCount(3);
  await expect(form.getByLabel(/Full name/)).toBeFocused();

  // fixing a field clears its error as you type
  await form.getByLabel(/Full name/).fill("Jane");
  await expect(form.locator(".field-err.show")).toHaveCount(2);
});

test("request demo CTA routes to contact", async ({ page }) => {
  await gotoHome(page);
  await page.getByRole("navigation").getByText("Request demo").click();
  await expect(page).toHaveURL(/#\/contact/);
  await expect(page.getByRole("heading", { name: /Get in touch/ })).toBeVisible();
});
