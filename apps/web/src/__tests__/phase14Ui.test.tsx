import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { DishRecommendationCard } from "../components/genie/DishRecommendationCard";
import { SafeMarkdown, sanitizeMarkdownUrl } from "../components/genie/SafeMarkdown";
import { ToolActivity } from "../components/genie/ToolActivity";

describe("Phase 14 Genie UI components", () => {
  afterEach(() => {
    cleanup();
  });
  it("renders safe Markdown formatting and strips raw HTML, images, and javascript: links", () => {
    expect(sanitizeMarkdownUrl("javascript:alert(1)")).toBe("");
    expect(sanitizeMarkdownUrl("data:text/html,<script>alert(1)</script>")).toBe("");
    expect(sanitizeMarkdownUrl("https://twiggy-genie.example/menu")).toBe(
      "https://twiggy-genie.example/menu"
    );

    const { container } = render(
      <SafeMarkdown
        content={
          "**Rava Upma (Combo)** for **₹180**\n\n- Vegetarian\n\n<script>alert('xss')</script>\n\n[Click](javascript:alert(1)) ![x](https://evil.test/a.png)"
        }
      />
    );

    expect(screen.getByText("Rava Upma (Combo)").tagName).toBe("STRONG");
    expect(screen.getByText("₹180").tagName).toBe("STRONG");
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
  });

  it("disables Add button on closed or unavailable dish cards and shows diet & rupee price", () => {
    const onAdd = vi.fn();
    render(
      <MemoryRouter>
        <DishRecommendationCard
          dish={{
            dish_id: "D2115",
            restaurant_id: "R85",
            restaurant_name: "Sweet Corner 85",
            name: "Rava Upma (Combo)",
            price_paise: 18000,
            veg_type: "veg",
            jain_friendly: false,
            spice_level: 1,
            known_allergens: ["dairy"],
            estimated_delivery_minutes: 25,
            is_open: false,
            can_order_now: false
          }}
          adding={false}
          onAdd={onAdd}
        />
      </MemoryRouter>
    );

    expect(screen.getByText("₹180")).toBeTruthy();
    expect(screen.getByText(/Contains: dairy/i)).toBeTruthy();
    const btn = screen.getByTestId("genie-add-D2115") as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toContain("Closed");
  });

  it("shows truthful ToolActivity summary when a tool fails alongside successes", () => {
    render(
      <ToolActivity
        items={[
          { toolName: "search_restaurants", label: "Searching restaurants", status: "success", durationMs: 110 },
          { toolName: "add_to_cart", label: "Updating your cart", status: "error", durationMs: 42 }
        ]}
      />
    );
    expect(screen.getByText("1 completed, 1 rejected")).toBeTruthy();
  });
});
