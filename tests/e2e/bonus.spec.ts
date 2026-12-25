import { expect, test } from "@playwright/test";

test.describe("Phase 12 Bonus Features Browser E2E", () => {
  test("verifies /preferences, /groups, and /genie voice controls", async ({ page }, testInfo) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const uniqueEmail = `p12_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@example.com`;
    await page.goto("/register", { waitUntil: "networkidle" });
    await page.fill("#reg-name", "Phase 12 Tester");
    await page.fill("#reg-email", uniqueEmail);
    await page.fill("#reg-password", "TestPassword@123");
    await page.fill("#reg-confirm", "TestPassword@123");
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/profile/, { timeout: 10_000 });

    // 1. /preferences
    await page.goto("/preferences", { waitUntil: "networkidle" });
    await expect(page.locator("h1")).toContainText("Food Preferences");
    if (testInfo.project.name === "desktop") {
      await page.screenshot({
        path: "C:/Users/BIT/.gemini/antigravity/brain/a49d37f8-2f4d-4721-9db4-060724185505/scratch/phase12-preference-settings.png"
      });
    }

    // 2. /groups
    await page.goto("/groups", { waitUntil: "networkidle" });
    await expect(page.locator("h1")).toContainText("Group Order");
    if (testInfo.project.name === "desktop") {
      await page.screenshot({
        path: "C:/Users/BIT/.gemini/antigravity/brain/a49d37f8-2f4d-4721-9db4-060724185505/scratch/phase12-group-dashboard.png"
      });
    }

    // 3. /genie voice toggle & composer
    await page.goto("/genie", { waitUntil: "networkidle" });
    await expect(page.getByTestId("genie-voice-reply-toggle")).toBeVisible();
    if (testInfo.project.name === "desktop") {
      await page.screenshot({
        path: "C:/Users/BIT/.gemini/antigravity/brain/a49d37f8-2f4d-4721-9db4-060724185505/scratch/phase12-voice-idle.png"
      });
    }

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);
    expect(pageErrors).toEqual([]);
  });
});
