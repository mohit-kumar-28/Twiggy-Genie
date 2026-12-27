import * as matchers from "@testing-library/jest-dom/matchers";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DishDetailsModal } from "../components/DishDetailsModal";
import { ThemeToggle } from "../components/ui";
import { CartProvider } from "../context/CartContext";
import { AuthProvider } from "../context/AuthContext";
import { ThemeProvider } from "../context/ThemeContext";
import { resolveFoodImage } from "../lib/foodImageResolver";
import { WelcomePage } from "../pages/WelcomePage";

expect.extend(matchers);

describe("Phase 15 Design System, Theme & Food Imagery", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    document.documentElement.dataset.theme = "light";
  });

  it("enforces dietary truthfulness in resolveFoodImage (never shows meat/egg photos for veg/jain)", () => {
    const jainAloo = resolveFoodImage({
      dishName: "Aloo Paratha",
      cuisine: "North Indian",
      vegType: "veg",
      jainFriendly: true
    });
    expect(jainAloo.src).not.toContain("aloo-paratha");
    expect(jainAloo.src).not.toContain("butter-chicken");

    const vegSeafood = resolveFoodImage({
      dishName: "Special Coastal Platter",
      cuisine: "Seafood",
      vegType: "veg",
      jainFriendly: false
    });
    expect(vegSeafood.src).not.toContain("seafood-curry");
    expect(vegSeafood.src).toContain("veg-thali");

    const jainDosa = resolveFoodImage({
      dishName: "Masala Dosa",
      cuisine: "South Indian",
      vegType: "veg",
      jainFriendly: true
    });
    expect(jainDosa.src).toContain("south-indian-dosa");
  });

  it("persists Light / Dark / System theme preference and updates document theme attribute", async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>
    );

    await user.click(screen.getByTestId("theme-opt-dark"));
    expect(localStorage.getItem("twiggy_theme")).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");

    await user.click(screen.getByTestId("theme-opt-light"));
    expect(localStorage.getItem("twiggy_theme")).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("renders DishDetailsModal with accessible dialog semantics and Escape close handling", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <MemoryRouter>
        <ThemeProvider>
          <AuthProvider>
            <CartProvider>
              <DishDetailsModal
                dish={{
                  id: "D101",
                  restaurantId: "R001",
                  name: "Paneer Tikka Masala",
                  category: "Curry",
                  price: 260,
                  pricePaise: 26000,
                  vegType: "veg",
                  jainFriendly: false,
                  spiceLevel: 3,
                  spiceLabel: "Medium",
                  allergens: ["dairy"],
                  prepTimeMinutes: 18,
                  estimatedDeliveryMinutes: 28,
                  travelTimeMinutes: 10,
                  rating: 4.6,
                  isAvailable: true,
                  eligibility: { eligible: true, reasons: [] }
                }}
                cuisine="North Indian"
                restaurantName="Green Tadka"
                restaurantOpen={true}
                onClose={onClose}
              />
            </CartProvider>
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole("dialog", { name: "Paneer Tikka Masala" })).toBeInTheDocument();
    expect(screen.getByText(/Tagged allergens: dairy/i)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders Landing categories, steps, cities, and stores draft prompt cleanly", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ThemeProvider>
          <AuthProvider>
            <WelcomePage />
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>
    );

    expect(screen.getByText("Hungry? Just ask Genie.")).toBeInTheDocument();
    expect(screen.getByTestId("landing-category-carousel")).toBeInTheDocument();
    expect(screen.getByText("Tell Genie what you want")).toBeInTheDocument();
    expect(screen.getByText("Bengaluru")).toBeInTheDocument();
    expect(screen.getByText("Pune")).toBeInTheDocument();

    const promptInput = screen.getByLabelText("Try an example food request");
    await user.type(promptInput, "Spicy Jain noodles");
    expect((promptInput as HTMLInputElement).value).toBe("Spicy Jain noodles");
  });
});

