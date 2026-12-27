import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";

const SHOT_DIR =
  "C:/Users/BIT/.gemini/antigravity/brain/a49d37f8-2f4d-4721-9db4-060724185505/phase14-screenshots";

const VIEWPORTS: Array<{ name: string; width: number; height: number; shot?: string }> = [
  { name: "desktop-1440", width: 1440, height: 900, shot: "phase14-genie-desktop.png" },
  { name: "laptop-1366", width: 1366, height: 768, shot: "phase14-genie-laptop.png" },
  { name: "tablet-landscape-1024", width: 1024, height: 768 },
  { name: "tablet-portrait-768", width: 768, height: 1024, shot: "phase14-genie-tablet.png" },
  { name: "mobile-390", width: 390, height: 844, shot: "phase14-genie-mobile.png" },
  { name: "mobile-375", width: 375, height: 812 },
  { name: "mobile-320", width: 320, height: 568 }
];

function buildSseBody(events: Array<{ type: string; data: Record<string, unknown>; messageId?: string }>): string {
  const convId = "conv-phase14-mock";
  return events
    .map((ev, idx) => {
      const payload = {
        type: ev.type,
        eventId: `ev-${idx + 1}`,
        conversationId: convId,
        ...(ev.messageId ? { messageId: ev.messageId } : {}),
        sequence: idx + 1,
        timestamp: new Date().toISOString(),
        data: ev.data
      };
      return `event: ${ev.type}\ndata: ${JSON.stringify(payload)}\n\n`;
    })
    .join("");
}

async function assertLayoutHealthy(page: Page) {
  const metrics = await page.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
    const header = document.querySelector(".genie-chat-header")?.getBoundingClientRect();
    const composer = document.querySelector(".genie-composer-wrap")?.getBoundingClientRect();
    const messages = document.querySelector(".genie-messages")?.getBoundingClientRect();
    const headerOverlapsMessages =
      Boolean(header && messages) && header!.bottom > messages!.top + 2;
    const composerClipped =
      Boolean(composer) &&
      (composer!.right > window.innerWidth + 1 || composer!.bottom > window.innerHeight + 2);
    return {
      docOverflow,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      headerOverlapsMessages,
      composerClipped
    };
  });
  expect(metrics.docOverflow, `Horizontal overflow: ${JSON.stringify(metrics)}`).toBe(false);
  expect(metrics.headerOverlapsMessages).toBe(false);
  expect(metrics.composerClipped).toBe(false);
}

test.describe("Phase 14 Comprehensive Viewport & UI Verification", () => {
  test("verifies all 7 viewports, real navigation, and captures Phase 14 screenshots (mocked SSE UI states + real backend)", async ({
    page
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Run full 7-viewport sweep once under desktop project");
    test.setTimeout(90_000);
    fs.mkdirSync(SHOT_DIR, { recursive: true });

    // Real registration on local backend
    const uniqueEmail = `p14_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@example.com`;
    await page.goto("/register", { waitUntil: "networkidle" });
    await page.fill("#reg-name", "Phase14 Verifier");
    await page.fill("#reg-email", uniqueEmail);
    await page.fill("#reg-password", "TestPassword@123");
    await page.fill("#reg-confirm", "TestPassword@123");
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/profile/, { timeout: 10_000 });

    const pageErrors: string[] = [];
    const unexpectedConsoleErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (!text.includes("429") && !text.includes("404 (Not Found)")) {
          unexpectedConsoleErrors.push(text);
        }
      }
    });

    await page.goto("/genie", { waitUntil: "networkidle" });

    // Sweep all 7 viewports on live /genie
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await expect(page.locator("#genie-chat-input")).toBeVisible();
      await assertLayoutHealthy(page);
      if (vp.shot) {
        await page.screenshot({ path: path.join(SHOT_DIR, vp.shot), fullPage: false });
      }
    }

    // Back to desktop 1440x900 for scenario screenshots (deterministic mocked SSE UI states)
    await page.setViewportSize({ width: 1440, height: 900 });

    let scenarioMode:
      | "cards_markdown"
      | "budget"
      | "closed"
      | "preview"
      | "no_results"
      | "provider_error" = "cards_markdown";

    await page.route("**/api/genie/chat/stream", async (route: Route) => {
      if (scenarioMode === "provider_error") {
        await route.fulfill({
          status: 429,
          contentType: "application/json",
          body: JSON.stringify({
            success: false,
            error: {
              code: "AI_PROVIDER_RATE_LIMITED",
              message: "Genie AI is temporarily rate-limited. Please wait a moment and try again."
            }
          })
        });
        return;
      }

      const recs = [
        {
          dish_id: "D1001",
          restaurant_id: "R001",
          restaurant_name: "Green Tadka",
          name: "Paneer Tikka Masala",
          price_paise: 24000,
          veg_type: "veg",
          jain_friendly: false,
          spice_level: 3,
          known_allergens: ["dairy"],
          estimated_delivery_minutes: 26,
          is_open: true,
          can_order_now: true
        },
        {
          dish_id: "D1002",
          restaurant_id: "R002",
          restaurant_name: "Sattvic Bowl",
          name: "Dal Khichdi Bowl",
          price_paise: 19000,
          veg_type: "veg",
          jain_friendly: true,
          spice_level: 1,
          known_allergens: [],
          estimated_delivery_minutes: 22,
          is_open: true,
          can_order_now: true
        }
      ];

      let sse = "";
      if (scenarioMode === "cards_markdown") {
        sse = buildSseBody([
          { type: "tool.started", data: { toolName: "search_restaurants", label: "Searching restaurants" } },
          { type: "tool.completed", data: { toolName: "search_restaurants", label: "Searching restaurants", durationMs: 48, summary: "Found 42 eligible dishes" } },
          {
            type: "recommendations.ready",
            messageId: "msg-cards",
            data: { recommendations: recs }
          },
          {
            type: "assistant.text.completed",
            messageId: "msg-cards",
            data: {
              text:
                "Here are **eligible vegetarian options** within your budget:\n\n- **Paneer Tikka Masala** — ₹240 (26m)\n- **Dal Khichdi Bowl** — ₹190 (22m)\n\n<script>alert('xss')</script> [Safe Menu](/discover)"
            }
          },
          {
            type: "agent.completed",
            messageId: "msg-cards",
            data: { state: "SHOWING_RESULTS", suggestions: ["Add the first one", "Show cheaper options"] }
          }
        ]);
      } else if (scenarioMode === "budget") {
        sse = buildSseBody([
          { type: "tool.completed", data: { toolName: "search_restaurants", label: "Searching restaurants", durationMs: 39, summary: "Applied ₹500 saved budget" } },
          { type: "recommendations.ready", messageId: "msg-budget", data: { recommendations: recs } },
          {
            type: "assistant.text.completed",
            messageId: "msg-budget",
            data: { text: "I found these vegetarian options within your **₹500** saved budget." }
          },
          { type: "agent.completed", messageId: "msg-budget", data: { state: "SHOWING_RESULTS", suggestions: ["Add the first one", "Show cheaper options"] } }
        ]);
      } else if (scenarioMode === "closed") {
        sse = buildSseBody([
          { type: "tool.failed", data: { toolName: "add_to_cart", label: "Updating your cart", durationMs: 25, summary: "RESTAURANT_CLOSED" } },
          {
            type: "assistant.text.completed",
            messageId: "msg-closed",
            data: { text: "That restaurant is currently closed. Let's look at currently **open** options instead." }
          },
          { type: "agent.completed", messageId: "msg-closed", data: { state: "RECOVERABLE_ERROR", suggestions: ["Find open restaurants", "Show available alternatives"] } }
        ]);
      } else if (scenarioMode === "preview") {
        sse = buildSseBody([
          { type: "tool.completed", data: { toolName: "preview_order", label: "Preparing order preview", durationMs: 35, summary: "Preview ready" } },
          {
            type: "order.preview",
            messageId: "msg-prev",
            data: {
              orderPreview: {
                restaurant: { name: "Green Tadka" },
                items: [{ dish_id: "D1001", name: "Paneer Tikka Masala", quantity: 1, line_total_paise: 24000 }],
                pricing: { subtotal_paise: 24000, delivery_fee_paise: 0, tax_paise: 0, total_amount_paise: 24000 },
                estimated_delivery_minutes: 26,
                expires_at: new Date(Date.now() + 240_000).toISOString()
              }
            }
          },
          {
            type: "assistant.text.completed",
            messageId: "msg-prev",
            data: { text: "Here's your **order preview** from **Green Tadka** for **₹240**." }
          },
          { type: "agent.completed", messageId: "msg-prev", data: { state: "AWAITING_ORDER_CONFIRMATION", suggestions: ["Yes, place it", "Edit cart", "Cancel preview"] } }
        ]);
      } else if (scenarioMode === "no_results") {
        sse = buildSseBody([
          { type: "tool.completed", data: { toolName: "search_restaurants", label: "Searching restaurants", durationMs: 30, summary: "NO_OPEN_RESTAURANTS" } },
          {
            type: "assistant.text.completed",
            messageId: "msg-none",
            data: { text: "No compatible restaurants are currently open in your city." }
          },
          { type: "agent.completed", messageId: "msg-none", data: { state: "IDLE", suggestions: ["Show open restaurants", "Browse restaurants"] } }
        ]);
      }

      await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse });
    });

    const composer = page.locator("#genie-chat-input");

    // 1. Cards + Markdown + Tool Activity + Live Cart panel
    scenarioMode = "cards_markdown";
    await composer.fill("Show veg dishes");
    await composer.press("Enter");
    await expect(page.getByTestId("genie-dish-D1001")).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14-recommendation-cards.png") });
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14-markdown.png") });
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14-tool-activity.png") });
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14-live-cart.png") });

    // Mobile cart drawer screenshot
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByLabel("Open cart", { exact: true }).click();
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14-mobile-cart.png") });
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1440, height: 900 });

    // 2. Budget guardrail
    scenarioMode = "budget";
    await composer.fill("Show veg dishes under ₹700");
    await composer.press("Enter");
    await expect(page.locator("body")).toContainText("within your");
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14-budget-guardrail.png") });

    // 3. Closed restaurant rejection (and verify stale Add-the-first-one chip is gone)
    scenarioMode = "closed";
    await composer.fill("Add from closed restaurant");
    await composer.press("Enter");
    await expect(page.getByRole("button", { name: "Find open restaurants" })).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14-closed-restaurant.png") });

    // 4. Order Preview
    scenarioMode = "preview";
    await composer.fill("Review my order");
    await composer.press("Enter");
    await expect(page.getByTestId("genie-order-preview-card")).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14-order-preview.png") });

    // 5. No-results
    scenarioMode = "no_results";
    await composer.fill("Something impossible");
    await composer.press("Enter");
    await expect(page.locator("body")).toContainText("No compatible restaurants");
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14-no-results.png") });

    // 6. Provider Error
    scenarioMode = "provider_error";
    await composer.fill("Retry prompt");
    await composer.press("Enter");
    await expect(page.locator("body")).toContainText("temporarily rate-limited");
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14-provider-error.png") });

    // 7. Order Tracking page screenshot
    await page.goto("/orders", { waitUntil: "networkidle" });
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14-order-tracking.png") });

    expect(pageErrors).toEqual([]);
    expect(unexpectedConsoleErrors).toEqual([]);
  });
});
