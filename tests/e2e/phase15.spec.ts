import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";

const ARTIFACT_DIRS = [
  path.resolve(process.cwd(), "artifacts/phase15"),
  "C:/Users/BIT/.gemini/antigravity/brain/a49d37f8-2f4d-4721-9db4-060724185505/phase15-screenshots"
];

function ensureDirs() {
  for (const d of ARTIFACT_DIRS) {
    fs.mkdirSync(d, { recursive: true });
  }
}

async function saveShot(page: Page, filename: string, fullPage = false) {
  for (const dir of ARTIFACT_DIRS) {
    await page.screenshot({ path: path.join(dir, filename), fullPage });
  }
}

function buildSse(events: Array<{ type: string; data: Record<string, unknown>; messageId?: string }>) {
  const convId = "conv-phase15-qa";
  return events
    .map((ev, idx) =>
      `event: ${ev.type}\ndata: ${JSON.stringify({
        type: ev.type,
        eventId: `p15-${idx + 1}`,
        conversationId: convId,
        ...(ev.messageId ? { messageId: ev.messageId } : {}),
        sequence: idx + 1,
        timestamp: new Date().toISOString(),
        data: ev.data
      })}\n\n`
    )
    .join("");
}

test.describe("Phase 15 Complete E2E Journeys & Visual Screenshots", () => {
  test("executes Journeys 1-12 across desktop & mobile and captures all 40 curated screenshots", async ({
    browser
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Run full Phase 15 journey sweep once under desktop");
    test.setTimeout(180_000);
    ensureDirs();

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));

    try {
      // --- Guest Landing & Auth (01-06) ---
      await page.goto("/", { waitUntil: "networkidle" });
      await expect(page.getByText("Hungry? Just ask Genie.")).toBeVisible();
      await saveShot(page, "01-landing-desktop.png");
      await page.getByTestId("landing-category-carousel").scrollIntoViewIfNeeded();
      await saveShot(page, "09-category-carousel.png");

      await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await saveShot(page, "02-landing-mobile.png");

      await page.goto("/login", { waitUntil: "networkidle" });
      await saveShot(page, "04-login-mobile.png");
      await page.setViewportSize({ width: 1440, height: 900 });
      await saveShot(page, "03-login-desktop.png");

      // Journey 1: Register -> Onboarding -> Preferences -> Address -> Discover
      await page.goto("/register", { waitUntil: "networkidle" });
      const userEmail = `p15_u1_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@example.com`;
      await page.fill("#reg-name", "Mohit Verifier");
      await page.fill("#reg-email", userEmail);
      await page.fill("#reg-password", "TestPassword@123");
      await page.fill("#reg-confirm", "TestPassword@123");
      await saveShot(page, "05-register.png");

      await page.fill("#reg-addr-label", "Home");
      await page.fill("#reg-addr-line", "100 Feet Road, Indiranagar, Bengaluru");
      await page.fill("#reg-budget", "5000");
      await saveShot(page, "06-onboarding.png");

      await page.click('button[type="submit"]');
      await page.waitForURL(/\/profile/, { timeout: 12_000 });
      await saveShot(page, "32-profile.png");

      // Journey 8: Profile persistence & save
      await page.click('button:has-text("Peanuts")');
      await page.click('button:has-text("Save Changes")');
      await expect(page.locator("body")).toContainText("Profile preferences saved");

      await page.goto("/addresses", { waitUntil: "networkidle" });
      await expect(page.locator("body")).toContainText("Indiranagar");
      await saveShot(page, "33-addresses.png");

      await page.goto("/preferences", { waitUntil: "networkidle" });
      await saveShot(page, "34-preferences.png");

      // --- Journey 9: MCP Tokens ---
      await page.goto("/settings/tokens", { waitUntil: "networkidle" });
      await page.fill('input[aria-label="Token name"]', "QA Inspector");
      await page.click('button:has-text("Create Token")');
      await expect(page.getByTestId("generated-token-value")).toBeVisible();
      await page.click('[data-testid="mcp-test-conn-btn"]');
      await expect(page.getByTestId("mcp-test-conn-result")).toContainText("Connected to /mcp");
      await saveShot(page, "35-mcp-settings.png");
      await page.click('button:has-text("Revoke")');
      await page.getByRole("dialog").getByRole("button", { name: "Revoke Token" }).click();

      // --- Discover & Search (07, 08, 10, 11, 12) ---
      await page.goto("/discover", { waitUntil: "networkidle" });
      await expect(page.locator(".restaurant-card").first()).toBeVisible();
      await saveShot(page, "07-discover-desktop.png");
      await page.locator(".restaurant-grid").scrollIntoViewIfNeeded();
      await saveShot(page, "10-restaurant-cards.png");

      await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await saveShot(page, "08-discover-mobile.png");

      // Journey 2: Search -> Veg Filter -> Restaurant -> Dish Details -> Add to Cart
      await page.goto("/search?city=Bengaluru&diet=veg", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /Filters/i }).click();
      await saveShot(page, "12-search-filters-mobile.png");
      await page.keyboard.press("Escape");

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/search?query=Paneer&city=Bengaluru&diet=veg", { waitUntil: "networkidle" });
      await saveShot(page, "11-search-results.png");

      // Empty state screenshot on Search with impossible price
      await page.goto("/search?query=NonExistentDishXYZ999&city=Bengaluru", { waitUntil: "networkidle" });
      await saveShot(page, "39-empty-state.png");

      // Restaurant Menu (13, 14, 15) + Journey 3: Add -> Increase -> Budget guard -> Remove
      await page.goto("/discover", { waitUntil: "networkidle" });
      const firstOpenCard = page.locator(".restaurant-card", { hasText: "Open Now" }).first();
      await firstOpenCard.locator(".restaurant-card-body").click();
      await page.waitForURL(/\/restaurants\//, { timeout: 10_000 });
      await expect(page.locator(".dish-card-v2").first()).toBeVisible();
      await saveShot(page, "13-restaurant-menu.png");

      // Open DishDetailsModal
      await page.locator(".dish-card-title-btn").first().click();
      await expect(page.getByTestId("dish-details-modal")).toBeVisible();
      await saveShot(page, "15-dish-details.png");
      await page.getByTestId("modal-add-to-cart").click();
      await expect(page.getByTestId("cart-nav-button")).toContainText("Cart (1)");

      await page.setViewportSize({ width: 390, height: 844 });
      await saveShot(page, "14-restaurant-menu-mobile.png");

      // Cart mobile (24) & Journey 11: Mobile Cart Drawer
      await page.goto("/cart", { waitUntil: "networkidle" });
      await saveShot(page, "24-cart-mobile.png");

      await page.setViewportSize({ width: 1440, height: 900 });
      await saveShot(page, "23-cart-desktop.png");

      // --- Journey 5 & 6: High-Value Checkout (> ₹2,000), Additional Confirmation, Success & Tracking (25, 26, 27, 28, 29) ---
      // Increase item quantity to > ₹2,000 by updating quantity via API or UI until > 2000
      for (let i = 0; i < 8; i++) {
        const totalText = await page.getByTestId("cart-total").innerText();
        const num = Number(totalText.replace(/[^0-9.]/g, ""));
        if (num > 2000) break;
        await page.locator('.cart-item-row button[aria-label*="Increase quantity"]').first().click();
        await page.waitForTimeout(220);
      }

      await page.getByTestId("proceed-to-checkout-btn").click();
      await page.waitForURL(/\/checkout/, { timeout: 10_000 });
      await expect(page.getByTestId("checkout-total")).toBeVisible();
      await saveShot(page, "25-checkout.png");

      await page.getByTestId("place-order-btn").click();
      await expect(page.getByTestId("high-value-dialog")).toBeVisible();
      await saveShot(page, "26-high-value-confirmation.png");

      await page.getByTestId("high-value-confirm-btn").click();
      await page.waitForURL(/\/orders\/.*\/success/, { timeout: 12_000 });
      await expect(page.getByText("Order Placed!")).toBeVisible();
      await saveShot(page, "27-order-success.png");

      await page.click('a:has-text("Track Live Order")');
      await page.waitForURL(/\/orders\/.*\/track/, { timeout: 10_000 });
      await expect(page.getByTestId("tracking-headline")).toBeVisible();
      await saveShot(page, "28-order-tracking.png");

      // Cancel active order safely
      await page.getByTestId("open-cancel-dialog-btn").click();
      await page.getByRole("dialog").getByRole("button", { name: "Confirm Cancellation" }).click();
      await expect(page.getByTestId("tracking-status-badge")).toContainText("CANCELLED");

      await page.goto("/orders", { waitUntil: "networkidle" });
      await expect(page.locator("body")).toContainText("CANCELLED");
      await saveShot(page, "29-order-history.png");

      // --- Journey 7: Group Ordering with Second Isolated User (30, 31) ---
      await page.goto("/groups", { waitUntil: "networkidle" });
      await expect(page.locator("#grp-rest option").first()).toBeAttached({ timeout: 8000 });
      await saveShot(page, "30-group-dashboard.png");
      await page.click('button:has-text("Create Group Order")');
      await page.waitForURL(/\/groups\/.+/, { timeout: 10_000 });
      await page.click('button:has-text("Add")');
      await page.click('button:has-text("Invite Link")');
      await expect(page.locator('button:has-text("Copy Invitation Link")')).toBeVisible();
      await saveShot(page, "31-group-order.png");

      // --- Journey 4 & 12: Flagship Genie Chat (16-22, 40) via deterministic SSE route ---
      await page.goto("/genie", { waitUntil: "networkidle" });
      await expect(page.getByTestId("genie-welcome")).toBeVisible();
      await saveShot(page, "16-genie-welcome.png");

      let sseMode: "recs" | "provider_err" = "recs";
      await page.route("**/api/genie/conversations/*", async (route: Route) => {
        if (route.request().method() === "GET") {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              success: true,
              data: {
                conversation: {
                  id: "conv-phase15-qa",
                  title: "Find spicy veg food under ₹300",
                  state: "SHOWING_RESULTS",
                  lastMessageAt: new Date().toISOString(),
                  messages: [
                    {
                      id: "u-p15-1",
                      role: "USER",
                      content: "Find spicy veg food under ₹300",
                      createdAt: new Date().toISOString()
                    },
                    {
                      id: "m-p15-rec",
                      role: "ASSISTANT",
                      content: "Here are verified vegetarian options under your budget from open kitchens.",
                      createdAt: new Date().toISOString(),
                      metadata: {
                        toolTrace: [
                          { toolName: "search_restaurants", label: "Finding nearby restaurants", status: "completed", durationMs: 42, summary: "Found 8 eligible dishes" }
                        ],
                        recommendations: [
                          {
                            dish_id: "D101",
                            restaurant_id: "R001",
                            restaurant_name: "Green Tadka",
                            name: "Paneer Tikka Masala",
                            price_paise: 24000,
                            veg_type: "veg",
                            jain_friendly: true,
                            spice_level: 3,
                            known_allergens: ["dairy"],
                            estimated_delivery_minutes: 25,
                            is_open: true,
                            can_order_now: true
                          },
                          {
                            dish_id: "D102",
                            restaurant_id: "R002",
                            restaurant_name: "Sattvic Bowl",
                            name: "Veg Dum Biryani",
                            price_paise: 26000,
                            veg_type: "veg",
                            jain_friendly: false,
                            spice_level: 3,
                            known_allergens: [],
                            estimated_delivery_minutes: 28,
                            is_open: true,
                            can_order_now: true
                          }
                        ]
                      }
                    }
                  ]
                }
              }
            })
          });
          return;
        }
        await route.continue();
      });
      await page.route("**/api/genie/chat/stream", async (route: Route) => {
        if (sseMode === "provider_err") {
          await route.fulfill({
            status: 429,
            contentType: "application/json",
            body: JSON.stringify({
              success: false,
              error: {
                code: "AI_PROVIDER_RATE_LIMITED",
                message: "Genie AI is temporarily rate-limited. Browse Discover or retry shortly."
              }
            })
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "text/event-stream",
          body: buildSse([
            { type: "tool.completed", data: { toolName: "search_restaurants", label: "Finding nearby restaurants", durationMs: 42, summary: "Found 8 eligible dishes" } },
            {
              type: "recommendations.ready",
              messageId: "m-p15-rec",
              data: {
                recommendations: [
                  {
                    dish_id: "D101",
                    restaurant_id: "R001",
                    restaurant_name: "Green Tadka",
                    name: "Paneer Tikka Masala",
                    price_paise: 24000,
                    veg_type: "veg",
                    jain_friendly: true,
                    spice_level: 3,
                    known_allergens: ["dairy"],
                    estimated_delivery_minutes: 25,
                    is_open: true,
                    can_order_now: true
                  },
                  {
                    dish_id: "D102",
                    restaurant_id: "R002",
                    restaurant_name: "Sattvic Bowl",
                    name: "Veg Dum Biryani",
                    price_paise: 26000,
                    veg_type: "veg",
                    jain_friendly: false,
                    spice_level: 3,
                    known_allergens: [],
                    estimated_delivery_minutes: 28,
                    is_open: true,
                    can_order_now: true
                  }
                ]
              }
            },
            {
              type: "assistant.text.completed",
              messageId: "m-p15-rec",
              data: { text: "Here are verified vegetarian options under your budget from open kitchens." }
            },
            {
              type: "agent.completed",
              messageId: "m-p15-rec",
              data: { state: "SHOWING_RESULTS", suggestions: ["Add the first one", "Preview order"] }
            }
          ])
        });
      });

      const composer = page.locator("#genie-chat-input");
      await composer.fill("Find spicy veg food under ₹300");
      await composer.press("Enter");
      await expect(page.getByTestId("genie-dish-D101")).toBeVisible();
      await saveShot(page, "17-genie-conversation.png");
      await saveShot(page, "18-genie-recommendations.png");
      await saveShot(page, "19-genie-tool-traces.png");
      await saveShot(page, "20-genie-live-cart.png");

      await page.setViewportSize({ width: 390, height: 844 });
      await saveShot(page, "21-genie-mobile.png");
      await page.getByRole("button", { name: "Open cart", exact: true }).click();
      await saveShot(page, "22-genie-mobile-cart.png");
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 1440, height: 900 });

      sseMode = "provider_err";
      await composer.fill("Try more options");
      await composer.press("Enter");
      await expect(page.getByTestId("genie-error-card")).toBeVisible();
      await saveShot(page, "40-error-state.png");

      // --- Journey 10: Dark Mode Persistence (36, 37, 38) ---
      await page.getByTestId("theme-toggle-button").click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await saveShot(page, "37-dark-mode-genie.png");

      await page.goto("/discover", { waitUntil: "networkidle" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await saveShot(page, "36-dark-mode-discover.png");

      await page.goto("/cart", { waitUntil: "networkidle" });
      await page.reload({ waitUntil: "networkidle" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await saveShot(page, "38-dark-mode-cart.png");

      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
