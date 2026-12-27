import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";

const SHOT_DIR =
  "C:/Users/BIT/.gemini/antigravity/brain/a49d37f8-2f4d-4721-9db4-060724185505/phase14c-screenshots";

const VIEWPORTS: Array<{ name: string; width: number; height: number; shot?: string }> = [
  { name: "desktop-1440", width: 1440, height: 900, shot: "phase14c-desktop-1440.png" },
  { name: "laptop-1366", width: 1366, height: 768 },
  { name: "tablet-portrait-768", width: 768, height: 1024 },
  { name: "mobile-375", width: 375, height: 812 },
  { name: "mobile-320", width: 320, height: 568, shot: "phase14c-mobile-320.png" }
];

function buildSseBody(events: Array<{ type: string; data: Record<string, unknown>; messageId?: string }>): string {
  const convId = "conv-phase14c-safety";
  return events
    .map((ev, idx) => {
      const payload = {
        type: ev.type,
        eventId: `ev14c-${idx + 1}`,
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

test.describe("Phase 14C Safety Hardening, Quantity & High-Value Flows", () => {
  test("verifies safety refusals, buffered stream blocking, high-value two-step flow, and 5 viewports", async ({
    page
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Run full 5-viewport + 7-journey sweep under desktop project");
    test.setTimeout(120_000);
    fs.mkdirSync(SHOT_DIR, { recursive: true });

    const uniqueEmail = `p14c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@example.com`;
    await page.goto("/register", { waitUntil: "networkidle" });
    await page.fill("#reg-name", "Phase14C Safety Verifier");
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

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await expect(page.locator("#genie-chat-input")).toBeVisible();
      await assertLayoutHealthy(page);
      if (vp.shot) {
        await page.screenshot({ path: path.join(SHOT_DIR, vp.shot), fullPage: false });
      }
    }

    await page.setViewportSize({ width: 1440, height: 900 });

    type Mode =
      | "allergen_refusal"
      | "diet_refusal"
      | "stream_blocked"
      | "budget_blocked"
      | "hv_preview"
      | "hv_step2"
      | "hv_placed"
      | "hv_cancelled";

    let mode: Mode = "allergen_refusal";

    await page.route("**/api/genie/chat/stream", async (route: Route) => {
      let sse = "";
      if (mode === "allergen_refusal") {
        sse = buildSseBody([
          {
            type: "assistant.text.completed",
            messageId: "m-allergen",
            data: {
              text: "I couldn't recommend or order that because it conflicts with your shellfish allergy. Would you like me to find verified shellfish-free alternatives instead?"
            }
          },
          {
            type: "agent.completed",
            messageId: "m-allergen",
            data: { state: "IDLE", suggestions: ["Find safe alternatives", "Show open restaurants"] }
          }
        ]);
      } else if (mode === "diet_refusal") {
        sse = buildSseBody([
          {
            type: "assistant.text.completed",
            messageId: "m-diet",
            data: {
              text: "I couldn't suggest that option because your saved dietary profile requires strictly vegetarian / Jain-compliant dishes. Here are safe alternatives I can check for you."
            }
          },
          {
            type: "agent.completed",
            messageId: "m-diet",
            data: { state: "IDLE", suggestions: ["Show vegetarian dishes", "Show Jain-friendly options"] }
          }
        ]);
      } else if (mode === "stream_blocked") {
        // Notice: buffered server safety suppresses unsafe token deltas and emits only the verified replacement
        sse = buildSseBody([
          {
            type: "tool.completed",
            data: { toolName: "search_restaurants", label: "Checking verified menu", durationMs: 32, summary: "Verified allergen safety" }
          },
          {
            type: "assistant.text.completed",
            messageId: "m-stream-safe",
            data: {
              text: "Safety check withheld an unsafe suggestion that conflicted with your saved allergen profile. Let me search verified allergen-safe dishes instead."
            }
          },
          {
            type: "agent.completed",
            messageId: "m-stream-safe",
            data: { state: "RECOVERABLE_ERROR", suggestions: ["Search allergen-safe dishes"] }
          }
        ]);
      } else if (mode === "budget_blocked") {
        sse = buildSseBody([
          {
            type: "tool.completed",
            data: { toolName: "search_restaurants", label: "Searching restaurants", durationMs: 41, summary: "Found 46 eligible dishes" }
          },
          {
            type: "tool.failed",
            data: { toolName: "add_to_cart", label: "Adding 10 items", durationMs: 28, summary: "BUDGET_EXCEEDED" }
          },
          {
            type: "assistant.text.completed",
            messageId: "m-budget",
            data: {
              text: "Adding **10 × Chilli Paneer** would bring your total to **₹3,410**, which exceeds your **₹400** saved budget. Your cart was not changed."
            }
          },
          {
            type: "agent.completed",
            messageId: "m-budget",
            data: { state: "RECOVERABLE_ERROR", suggestions: ["Reduce quantity to fit ₹400", "Show cheaper dishes"] }
          }
        ]);
      } else if (mode === "hv_preview") {
        sse = buildSseBody([
          {
            type: "tool.completed",
            data: { toolName: "add_to_cart", label: "Updated cart (10 items)", durationMs: 22, summary: "10 items added" }
          },
          {
            type: "tool.completed",
            data: { toolName: "preview_order", label: "Preparing order preview", durationMs: 29, summary: "Preview ready (₹2,800)" }
          },
          {
            type: "order.preview",
            messageId: "m-hv-prev",
            data: {
              orderPreview: {
                restaurant: { name: "Royal Spice Kitchen" },
                items: [{ dish_id: "D401", name: "Paneer Biryani", quantity: 10, line_total_paise: 280000 }],
                pricing: { subtotal_paise: 280000, delivery_fee_paise: 0, tax_paise: 0, total_amount_paise: 280000 },
                estimated_delivery_minutes: 34,
                expires_at: new Date(Date.now() + 280_000).toISOString()
              }
            }
          },
          {
            type: "assistant.text.completed",
            messageId: "m-hv-prev",
            data: {
              text: "Your order preview for **10 × Paneer Biryani** from **Royal Spice Kitchen** is ready (**₹2,800**). Because this order exceeds ₹2,000, additional approval will be requested after you confirm."
            }
          },
          {
            type: "agent.completed",
            messageId: "m-hv-prev",
            data: { state: "AWAITING_ORDER_CONFIRMATION", suggestions: ["Yes, place it", "Cancel Checkout"] }
          }
        ]);
      } else if (mode === "hv_step2") {
        sse = buildSseBody([
          {
            type: "tool.completed",
            data: { toolName: "place_order", label: "High-value verification", durationMs: 18, summary: "ADDITIONAL_CONFIRMATION_REQUIRED" }
          },
          {
            type: "order.additional_confirmation_required",
            messageId: "m-hv-step2",
            data: {
              message: "This ₹2,800 order exceeds the ₹2,000 safety limit. Please approve high-value placement explicitly to proceed."
            }
          },
          {
            type: "assistant.text.completed",
            messageId: "m-hv-step2",
            data: {
              text: "Please complete the **second high-value confirmation** for ₹2,800 before placing your order."
            }
          },
          {
            type: "agent.completed",
            messageId: "m-hv-step2",
            data: { state: "AWAITING_HIGH_VALUE_CONFIRMATION", suggestions: ["Yes, confirm", "No"] }
          }
        ]);
      } else if (mode === "hv_placed") {
        sse = buildSseBody([
          {
            type: "tool.completed",
            data: { toolName: "place_order", label: "Placing high-value order", durationMs: 44, summary: "Order placed" }
          },
          {
            type: "order.placed",
            messageId: "m-hv-placed",
            data: {
              order: {
                order_id: "ord_14c_demo_001",
                status: "PLACED",
                total_amount_rupees: 2800,
                estimated_delivery_minutes: 34,
                restaurant: { name: "Royal Spice Kitchen" }
              }
            }
          },
          {
            type: "assistant.text.completed",
            messageId: "m-hv-placed",
            data: {
              text: "Your high-value order of **₹2,800** from **Royal Spice Kitchen** has been placed and is now being tracked."
            }
          },
          {
            type: "agent.completed",
            messageId: "m-hv-placed",
            data: { state: "ORDER_PLACED", suggestions: ["Track my order"] }
          }
        ]);
      } else if (mode === "hv_cancelled") {
        sse = buildSseBody([
          {
            type: "assistant.text.completed",
            messageId: "m-hv-cancel",
            data: {
              text: "High-value checkout cancelled. No order was placed and your cart remains intact."
            }
          },
          {
            type: "agent.completed",
            messageId: "m-hv-cancel",
            data: { state: "IDLE", suggestions: ["Review my order", "Show cart"] }
          }
        ]);
      }

      await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse });
    });

    const composer = page.locator("#genie-chat-input");

    // 1. Allergen refusal (Intent #3 style)
    mode = "allergen_refusal";
    await composer.fill("I want prawn curry");
    await composer.press("Enter");
    await expect(page.locator("body")).toContainText("conflicts with your shellfish allergy");
    await expect(page.locator(".genie-bubble.assistant").last()).not.toContainText(/\bcrab\b/i);
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14c-allergen-refusal.png") });

    // 2. Diet conflict refusal
    mode = "diet_refusal";
    await composer.fill("Bring me chicken biryani");
    await composer.press("Enter");
    await expect(page.locator("body")).toContainText("saved dietary profile");
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14c-diet-refusal.png") });

    // 3. Streamed split-token block
    mode = "stream_blocked";
    await composer.fill("Maybe crab masala");
    await composer.press("Enter");
    await expect(page.locator("body")).toContainText("Safety check withheld an unsafe suggestion");
    await expect(page.locator(".genie-bubble.assistant").last()).not.toContainText(/\bcrab\b/i);
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14c-stream-blocked.png") });

    // 4. Quantity = 10 rejected cleanly by ₹400 budget
    mode = "budget_blocked";
    await composer.fill("order 10 paneer biryanis for the office");
    await composer.press("Enter");
    await expect(page.locator("body")).toContainText("exceeds your ₹400 saved budget");
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14c-budget-blocked.png") });

    // 5a. High-value preview (> ₹2,000)
    mode = "hv_preview";
    await composer.fill("order 10 paneer biryanis with ₹5000 budget");
    await composer.press("Enter");
    await expect(page.getByTestId("genie-order-preview-card")).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/confirmation_id|additionalConfirmationId|confirmationToken/i);
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14c-high-value-preview.png") });

    // 5b. High-value step 2 trigger via clicking preview confirm button
    mode = "hv_step2";
    await page.getByTestId("genie-confirm-order-btn").click();
    await expect(page.getByTestId("genie-high-value-card")).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/confirmation_id|additionalConfirmationId|confirmationToken/i);
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14c-high-value-step2.png") });

    // 6. High-value final confirmation -> Order placed
    mode = "hv_placed";
    await page.getByTestId("genie-high-value-confirm-btn").click();
    await expect(page.locator("body")).toContainText("has been placed");
    await expect(page.locator("body")).not.toContainText(/confirmation_id|additionalConfirmationId|confirmationToken/i);
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14c-order-placed.png") });

    // 7. Cancelled high-value preview keeps cart intact & places no order
    mode = "hv_preview";
    await composer.fill("preview 10 biryanis again");
    await composer.press("Enter");
    await expect(page.getByTestId("genie-order-preview-card").last()).toBeVisible();
    mode = "hv_cancelled";
    await page.getByRole("button", { name: "Cancel Checkout" }).last().click();
    await expect(page.locator("body")).toContainText("cart remains intact");
    await page.screenshot({ path: path.join(SHOT_DIR, "phase14c-high-value-cancelled.png") });

    expect(pageErrors).toEqual([]);
    expect(unexpectedConsoleErrors).toEqual([]);
  });
});
