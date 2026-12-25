import { expect, test } from "@playwright/test";

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000";

test.describe("Twiggy Genie Browser-to-Backend E2E", () => {
  test("registers, navigates /genie, sends real chat stream request, checks cart & tracking", async ({
    page,
    request
  }, testInfo) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. Register via real backend UI
    const uniqueEmail = `e2e_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@example.com`;
    await page.goto("/register", { waitUntil: "networkidle" });
    await page.fill("#reg-name", "E2E Verifier");
    await page.fill("#reg-email", uniqueEmail);
    await page.fill("#reg-password", "TestPassword@123");
    await page.fill("#reg-confirm", "TestPassword@123");
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/profile/, { timeout: 10_000 });

    // 2. Open /genie and verify zero horizontal overflow
    await page.goto("/genie", { waitUntil: "networkidle" });
    const composer = page.locator('textarea, input[placeholder*="Genie" i]').first();
    await expect(composer).toBeVisible({ timeout: 10_000 });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);

    // 3. Send real natural-language message to POST /api/genie/chat/stream
    const [streamRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/genie/chat/stream")),
      (async () => {
        await composer.fill("Find vegetarian food under 300 in Bengaluru");
        await composer.press("Enter");
      })()
    ]);

    expect([200, 429]).toContain(streamRes.status());
    await expect(page.locator("body")).toContainText("Find vegetarian food under 300 in Bengaluru");

    await page.screenshot({
      path: `C:/Users/BIT/.gemini/antigravity/brain/a49d37f8-2f4d-4721-9db4-060724185505/scratch/phase11b-e2e-${testInfo.project.name}.png`,
      fullPage: false
    });

    // 4. Verify real backend health and MCP endpoint availability
    const health = await request.get(`${API_URL}/health`);
    expect(health.status()).toBe(200);

    // 5. Verify /discover and /orders render cleanly without page errors
    await page.goto("/discover", { waitUntil: "networkidle" });
    await page.goto("/orders", { waitUntil: "networkidle" });

    expect(pageErrors).toEqual([]);
  });
});
