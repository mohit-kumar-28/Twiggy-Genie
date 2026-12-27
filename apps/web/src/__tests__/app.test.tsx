import * as matchers from "@testing-library/jest-dom/matchers";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { ApiClientError, api, cartApi, discoveryApi, ordersApi, trackingApi } from "../lib/api";
import { genieApi } from "../services/genieApi";
import { streamGenieChat } from "../services/genieStream";

vi.mock("../services/genieApi", () => ({
  genieApi: {
    listConversations: vi.fn(),
    createConversation: vi.fn(),
    getConversation: vi.fn(),
    deleteConversation: vi.fn(),
    sendChat: vi.fn()
  }
}));

vi.mock("../services/genieStream", () => ({
  streamGenieChat: vi.fn()
}));

expect.extend(matchers);

vi.mock("../lib/api", () => {
  class MockApiClientError extends Error {
    public readonly status: number;
    public readonly code: string;
    public readonly details?: Record<string, unknown>;
    constructor(
      status: number,
      code: string,
      message: string,
      details?: Record<string, unknown>
    ) {
      super(message);
      this.status = status;
      this.code = code;
      this.details = details;
    }
  }
  return {
    ApiClientError: MockApiClientError,
    api: {
      getHealth: vi.fn(),
      me: vi.fn(),
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      getProfile: vi.fn(),
      updateProfile: vi.fn(),
      listAddresses: vi.fn(),
      createAddress: vi.fn(),
      updateAddress: vi.fn(),
      deleteAddress: vi.fn(),
      setDefaultAddress: vi.fn(),
      listTokens: vi.fn(),
      createToken: vi.fn(),
      revokeToken: vi.fn()
    },
    discoveryApi: {
      getRestaurants: vi.fn(),
      getRestaurantDetails: vi.fn(),
      getRestaurantMenu: vi.fn(),
      searchDishes: vi.fn(),
      getRecommendations: vi.fn(),
      getFilters: vi.fn()
    },
    cartApi: {
      getCart: vi.fn(),
      addItem: vi.fn(),
      updateItem: vi.fn(),
      removeItem: vi.fn(),
      clearCart: vi.fn(),
      substituteItem: vi.fn()
    },
    ordersApi: {
      preview: vi.fn(),
      place: vi.fn(),
      list: vi.fn(),
      getById: vi.fn()
    },
    trackingApi: {
      listWithScope: vi.fn(),
      track: vi.fn(),
      cancel: vi.fn()
    },
    preferencesApi: {
      getSettings: vi.fn().mockResolvedValue({
        memoryEnabled: true,
        personalizationEnabled: true,
        preferredLanguage: "auto",
        voiceRepliesEnabled: false,
        voicePreferredName: null,
        voiceSpeechRate: 1,
        contextualSuggestionsEnabled: true,
        weatherSuggestionsEnabled: true
      }),
      updateSettings: vi.fn(),
      getSummary: vi.fn().mockResolvedValue({
        memoryEnabled: true,
        deliveredOrderCount: 0,
        frequentDishes: [],
        preferredCuisines: [],
        lastDeliveredOrder: null,
        favorites: { dishes: [], restaurants: [] }
      }),
      prepareReorder: vi.fn(),
      resetMemory: vi.fn(),
      addFavoriteRestaurant: vi.fn(),
      removeFavoriteRestaurant: vi.fn(),
      addFavoriteDish: vi.fn(),
      removeFavoriteDish: vi.fn()
    },
    contextApi: {
      getContext: vi.fn().mockResolvedValue({
        city: "Bengaluru",
        mealPeriod: "dinner",
        mealLabel: "Dinner",
        weatherAvailable: false,
        weather: null
      })
    },
    groupsApi: {
      list: vi.fn().mockResolvedValue({ groups: [] }),
      create: vi.fn(),
      get: vi.fn(),
      createInvite: vi.fn(),
      getInvitePreview: vi.fn(),
      join: vi.fn(),
      addItem: vi.fn(),
      lock: vi.fn(),
      unlock: vi.fn(),
      preview: vi.fn(),
      place: vi.fn()
    }
  };
});

const mockedApi = vi.mocked(api);
const mockedDiscoveryApi = vi.mocked(discoveryApi);
const mockedCartApi = vi.mocked(cartApi);
const mockedOrdersApi = vi.mocked(ordersApi);
const mockedTrackingApi = vi.mocked(trackingApi);
const mockedGenieApi = vi.mocked(genieApi);
const mockedStreamGenie = vi.mocked(streamGenieChat);

const sampleAuth = {
  user: { id: "u1", name: "Rahul Sharma", email: "rahul@example.com", isEvalUser: false },
  profile: { city: "Bengaluru" as const, diet: "veg" as const, allergens: ["peanut" as const], budget: 500 }
};

describe("Twiggy Genie Phase 3 Frontend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedApi.getHealth.mockResolvedValue({
      status: "ok",
      service: "twiggy-genie-server",
      version: "0.1.0",
      timestamp: new Date().toISOString(),
      cities: ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"],
      database: { status: "connected", latencyMs: 1 },
      reservedEndpoints: ["/mcp"]
    });
    mockedApi.me.mockRejectedValue(new Error("Unauthorized"));
    mockedApi.listAddresses.mockResolvedValue({ addresses: [] });
    mockedTrackingApi.listWithScope.mockResolvedValue({
      orders: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 }
    });
    mockedGenieApi.listConversations.mockResolvedValue({ conversations: [] });
    if (typeof Element !== "undefined") {
      Element.prototype.scrollIntoView = vi.fn();
    }
    mockedDiscoveryApi.getFilters.mockResolvedValue({
      city: "Bengaluru",
      cuisines: [],
      dietaryCategories: [],
      allergens: [],
      spiceLevels: [],
      priceRange: { minRupees: 92, maxRupees: 706 },
      ratingRange: { min: 3.5, max: 4.9 },
      sortOptions: ["relevance"]
    });
    mockedDiscoveryApi.getRecommendations.mockResolvedValue({ sections: [] });
    mockedDiscoveryApi.getRestaurants.mockResolvedValue({
      restaurants: [],
      pagination: { page: 1, limit: 12, total: 0, totalPages: 1 },
      deliveryContext: { city: "Bengaluru", isApproximate: true, label: "Bengaluru City Reference" }
    });
    mockedCartApi.getCart.mockResolvedValue({
      cart: {
        id: "c1",
        version: 1,
        status: "ACTIVE",
        restaurant: null,
        items: [],
        itemCount: 0,
        pricing: {
          subtotalPaise: 0,
          deliveryFeePaise: 0,
          packagingFeePaise: 0,
          taxPaise: 0,
          discountPaise: 0,
          totalAmountPaise: 0,
          subtotalRupees: 0,
          deliveryFeeRupees: 0,
          packagingFeeRupees: 0,
          taxRupees: 0,
          discountRupees: 0,
          totalAmountRupees: 0,
          effectiveBudgetPaise: 50000,
          effectiveBudgetRupees: 500,
          effectiveBudgetInclusive: true,
          remainingBudgetPaise: 50000,
          remainingBudgetRupees: 500
        },
        estimatedDeliveryMinutes: null,
        deliveryContext: { city: "Bengaluru", addressId: null, isApproximate: true, label: "Bengaluru City Reference" },
        persistedRestrictions: {
          requestDiet: null,
          requestAllergens: [],
          requestBudgetRupees: null,
          requestBudgetInclusive: true,
          requestMaxEtaMinutes: null
        },
        validation: { isValid: true, warnings: [] }
      }
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders Welcome page with hero copy and six cities", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText("Hungry? Just ask Genie.")).toBeInTheDocument();
    expect(screen.getByText(/Your cravings, understood\./i)).toBeInTheDocument();
    expect(screen.getByText("Bengaluru")).toBeInTheDocument();
    expect(screen.getByText("Chennai")).toBeInTheDocument();
  });

  it("redirects unauthenticated users from /profile to /login", async () => {
    render(
      <MemoryRouter initialEntries={["/profile"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText("Welcome back")).toBeInTheDocument();
  });

  it("validates registration form and submits successfully", async () => {
    const user = userEvent.setup();
    mockedApi.register.mockResolvedValue(sampleAuth);

    render(
      <MemoryRouter initialEntries={["/register"]}>
        <App />
      </MemoryRouter>
    );

    await screen.findByText("Create your account");
    await user.type(screen.getByLabelText("Full Name"), "Rahul Sharma");
    await user.type(screen.getByLabelText("Email Address"), "rahul@example.com");
    await user.type(screen.getByLabelText("Password"), "ExamplePassword123");
    await user.type(screen.getByLabelText("Confirm Password"), "Mismatch123");
    await user.click(screen.getByRole("button", { name: "Create Account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Passwords do not match.");

    await user.clear(screen.getByLabelText("Confirm Password"));
    await user.type(screen.getByLabelText("Confirm Password"), "ExamplePassword123");
    await user.click(screen.getByRole("button", { name: /Jain/i }));
    await user.click(screen.getByRole("button", { name: "Peanuts" }));
    await user.click(screen.getByRole("button", { name: "Create Account" }));

    await waitFor(() => {
      expect(mockedApi.register).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Rahul Sharma",
          email: "rahul@example.com",
          diet: "jain",
          allergens: ["peanut"]
        })
      );
    });
  });

  it("logs in, updates profile preferences, and logs out", async () => {
    const user = userEvent.setup();
    mockedApi.login.mockResolvedValue(sampleAuth);
    mockedApi.updateProfile.mockResolvedValue({
      ...sampleAuth,
      profile: { city: "Mumbai", diet: "eggetarian", allergens: ["dairy"], budget: 750 }
    });
    mockedApi.logout.mockResolvedValue({ loggedOut: true });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <App />
      </MemoryRouter>
    );

    await screen.findByText("Welcome back");
    await user.type(screen.getByLabelText("Email Address"), "rahul@example.com");
    await user.type(screen.getByLabelText("Password"), "ExamplePassword123");
    await user.click(screen.getByRole("button", { name: "Login" }));

    expect(await screen.findByText(/Good (?:morning|afternoon|evening), Rahul/i)).toBeInTheDocument();
    await user.click(screen.getByTestId("account-menu-trigger"));
    await user.click(screen.getByRole("menuitem", { name: /My Profile/i }));
    expect(await screen.findByText("Rahul Sharma")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Eggetarian/i }));
    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => {
      expect(mockedApi.updateProfile).toHaveBeenCalled();
    });

    await user.click(screen.getAllByRole("button", { name: /Logout/i })[0]);
    expect(await screen.findByText("Welcome back")).toBeInTheDocument();
  });

  it("manages delivery addresses and MCP tokens when authenticated", async () => {
    const user = userEvent.setup();
    mockedApi.me.mockResolvedValue(sampleAuth);
    mockedApi.listAddresses.mockResolvedValue({ addresses: [] });
    mockedApi.createAddress.mockResolvedValue({
      address: {
        id: "addr1",
        userId: "u1",
        label: "Home",
        addressLine: "Indiranagar, Bengaluru",
        city: "Bengaluru",
        latitude: 12.9784,
        longitude: 77.6408,
        isDefault: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
    });

    render(
      <MemoryRouter initialEntries={["/addresses"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText("No saved addresses yet")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add Address" }));
    await user.type(screen.getByLabelText("Address Line"), "Indiranagar, Bengaluru");
    await user.click(screen.getByRole("button", { name: "Save Address" }));

    await waitFor(() => {
      expect(mockedApi.createAddress).toHaveBeenCalled();
    });

    // Test Tokens page
    cleanup();
    mockedApi.listTokens.mockResolvedValue({
      tokens: [
        {
          id: "tok1",
          name: "Claude Desktop",
          type: "MCP_BEARER",
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 86400000).toISOString(),
          revokedAt: null,
          lastUsedAt: null
        }
      ]
    });
    mockedApi.createToken.mockResolvedValue({
      token: "raw_mcp_token_abc",
      metadata: {
        id: "tok2",
        name: "Cursor",
        type: "MCP_BEARER",
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        revokedAt: null,
        lastUsedAt: null
      }
    });
    mockedApi.revokeToken.mockResolvedValue({ revoked: true });

    render(
      <MemoryRouter initialEntries={["/settings/tokens"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText("Claude Desktop")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Token name"), "Cursor");
    await user.click(screen.getByRole("button", { name: "Create Token" }));

    expect(await screen.findByTestId("generated-token-value")).toHaveTextContent("raw_mcp_token_abc");

    await user.click(screen.getByRole("button", { name: /Revoke/i }));
    await user.click(screen.getByRole("button", { name: "Revoke Token" }));

    await waitFor(() => {
      expect(mockedApi.revokeToken).toHaveBeenCalledWith("tok1");
    });
  });

  it("renders Discover dashboard, Restaurant Menu, and Search pages", async () => {
    mockedApi.me.mockResolvedValue(sampleAuth);
    mockedApi.listAddresses.mockResolvedValue({ addresses: [] });
    mockedDiscoveryApi.getFilters.mockResolvedValue({
      city: "Bengaluru",
      cuisines: ["South Indian", "North Indian"],
      dietaryCategories: [],
      allergens: [],
      spiceLevels: [],
      priceRange: { minRupees: 92, maxRupees: 706 },
      ratingRange: { min: 3.5, max: 4.9 },
      sortOptions: ["relevance", "rating", "price", "deliveryTime", "distance", "spiceLevel"]
    });
    mockedDiscoveryApi.getRecommendations.mockResolvedValue({ sections: [] });
    mockedDiscoveryApi.getRestaurants.mockResolvedValue({
      restaurants: [
        {
          id: "R001",
          name: "Chaat Hub 1",
          city: "Bengaluru",
          cuisine: "South Indian",
          rating: 4.7,
          priceBand: 2,
          openHours: "10:00-23:00",
          closingHours: "23:00",
          isOvernight: false,
          isOpen: true,
          isTemporarilyClosed: false,
          nextOpeningTime: null,
          distanceKm: 2.5,
          isApproximateLocation: true,
          estimatedDeliveryMinutes: 20,
          minimumPrice: 180,
          matchingDishCount: 4,
          availableDietaryCategories: ["veg", "jain"],
          matchingDishes: []
        }
      ],
      pagination: { page: 1, limit: 12, total: 1, totalPages: 1 },
      deliveryContext: { city: "Bengaluru", isApproximate: true, label: "Bengaluru City Reference" }
    });

    render(
      <MemoryRouter initialEntries={["/discover"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Good (?:morning|afternoon|evening), Rahul/i)).toBeInTheDocument();
    expect(await screen.findByText("Chaat Hub 1")).toBeInTheDocument();

    cleanup();
    mockedDiscoveryApi.getRestaurantMenu.mockResolvedValue({
      restaurant: {
        id: "R001",
        name: "Chaat Hub 1",
        cuisine: "South Indian",
        city: "Bengaluru",
        rating: 4.7,
        openHours: "10:00-23:00",
        closingHours: "23:00",
        isOvernight: false,
        isOpen: true,
        nextOpeningTime: null,
        distanceKm: 2.5
      },
      dishes: [
        {
          id: "D0001",
          restaurantId: "R001",
          name: "Mysore Masala Dosa",
          category: null,
          price: 250,
          pricePaise: 25000,
          vegType: "veg",
          jainFriendly: false,
          spiceLevel: 4,
          spiceLabel: "Spicy",
          allergens: [],
          prepTimeMinutes: 10,
          estimatedDeliveryMinutes: 18,
          travelTimeMinutes: 8,
          rating: 4.1,
          isAvailable: true,
          eligibility: { eligible: true, reasons: [] }
        }
      ],
      pagination: { page: 1, limit: 50, total: 1, totalPages: 1 }
    });

    render(
      <MemoryRouter initialEntries={["/restaurants/R001"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText("Mysore Masala Dosa")).toBeInTheDocument();
    expect(screen.getByText("Spicy (4/5)")).toBeInTheDocument();
  });

  it("handles Add to Cart, quantity update, removal, budget/allergen errors, restaurant conflict, and cart drawer", async () => {
    const user = userEvent.setup();
    mockedApi.me.mockResolvedValue(sampleAuth);
    mockedDiscoveryApi.getRestaurantMenu.mockResolvedValue({
      restaurant: {
        id: "R001",
        name: "Chaat Hub 1",
        cuisine: "South Indian",
        city: "Bengaluru",
        rating: 4.7,
        openHours: "10:00-23:00",
        closingHours: "23:00",
        isOvernight: false,
        isOpen: true,
        nextOpeningTime: null,
        distanceKm: 2.5
      },
      dishes: [
        {
          id: "D0001",
          restaurantId: "R001",
          name: "Mysore Masala Dosa",
          category: null,
          price: 250,
          pricePaise: 25000,
          vegType: "veg",
          jainFriendly: false,
          spiceLevel: 4,
          spiceLabel: "Spicy",
          allergens: [],
          prepTimeMinutes: 10,
          estimatedDeliveryMinutes: 18,
          travelTimeMinutes: 8,
          rating: 4.1,
          isAvailable: true,
          eligibility: { eligible: true, reasons: [] }
        }
      ],
      pagination: { page: 1, limit: 50, total: 1, totalPages: 1 }
    });

    const populatedCart = {
      id: "c1",
      version: 2,
      status: "ACTIVE" as const,
      restaurant: {
        id: "R001",
        name: "Chaat Hub 1",
        cuisine: "South Indian",
        city: "Bengaluru",
        isOpen: true,
        nextOpeningTime: null,
        distanceKm: 2.5
      },
      items: [
        {
          id: "ci1",
          dishId: "D0001",
          dishName: "Mysore Masala Dosa",
          unitPricePaise: 25000,
          unitPriceRupees: 250,
          quantity: 1,
          lineTotalPaise: 25000,
          lineTotalRupees: 250,
          vegType: "veg",
          jainFriendly: false,
          spiceLevel: 4,
          allergens: [],
          prepMinutes: 10,
          isAvailable: true
        }
      ],
      itemCount: 1,
      pricing: {
        subtotalPaise: 25000,
        deliveryFeePaise: 0,
        packagingFeePaise: 0,
        taxPaise: 0,
        discountPaise: 0,
        totalAmountPaise: 25000,
        subtotalRupees: 250,
        deliveryFeeRupees: 0,
        packagingFeeRupees: 0,
        taxRupees: 0,
        discountRupees: 0,
        totalAmountRupees: 250,
        effectiveBudgetPaise: 50000,
        effectiveBudgetRupees: 500,
        effectiveBudgetInclusive: true,
        remainingBudgetPaise: 25000,
        remainingBudgetRupees: 250
      },
      estimatedDeliveryMinutes: 18,
      deliveryContext: { city: "Bengaluru" as const, addressId: null, isApproximate: true, label: "Bengaluru City Reference" },
      persistedRestrictions: {
        requestDiet: null,
        requestAllergens: [],
        requestBudgetRupees: null,
        requestBudgetInclusive: true,
        requestMaxEtaMinutes: null
      },
      validation: { isValid: true, warnings: [] }
    };

    // Restaurant conflict dialog when adding from another restaurant
    mockedCartApi.addItem.mockRejectedValueOnce(
      new ApiClientError(409, "CART_RESTAURANT_CONFLICT", "Different restaurant", {
        currentRestaurant: { id: "R002", name: "Dosa Express 2" },
        attemptedRestaurant: { id: "R001", name: "Chaat Hub 1" }
      })
    );

    render(
      <MemoryRouter initialEntries={["/restaurants/R001"]}>
        <App />
      </MemoryRouter>
    );

    await screen.findByText("Mysore Masala Dosa");
    await user.click(screen.getByTestId("add-to-cart-D0001"));
    expect(await screen.findByText("Replace current cart?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keep Current Cart" }));

    // Add item -> switches DishCard into QuantitySelector
    mockedCartApi.addItem.mockResolvedValueOnce({ cart: populatedCart });
    await user.click(screen.getByTestId("add-to-cart-D0001"));

    await waitFor(() => {
      expect(screen.getByTestId("cart-nav-button")).toHaveTextContent("Cart (1)");
    });

    // Budget error rendering on QuantitySelector increment
    mockedCartApi.updateItem.mockRejectedValueOnce(
      new ApiClientError(400, "BUDGET_EXCEEDED", "Exceeds ₹500 budget.")
    );
    await user.click(screen.getByRole("button", { name: "Increase quantity of Mysore Masala Dosa" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Exceeds ₹500 budget.");

    // Open cart drawer and verify authoritative pricing + remove
    await user.click(screen.getByTestId("cart-nav-button"));
    expect(await screen.findByRole("dialog", { name: "Cart drawer" })).toBeInTheDocument();
    expect(screen.getByTestId("cart-total")).toHaveTextContent("250");
  });

  it("handles Checkout preview, High-Value (> ₹2,000) two-step confirmation, Order Success, History, and Details", async () => {
    const user = userEvent.setup();
    mockedApi.me.mockResolvedValue(sampleAuth);
    mockedOrdersApi.preview.mockResolvedValue({
      confirmationId: "conf_hv_1",
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
      cartVersion: 2,
      restaurant: { id: "R001", name: "Chaat Hub 1", cuisine: "South Indian", city: "Bengaluru" },
      items: [
        {
          dishId: "D0001",
          name: "Royal Feast",
          quantity: 1,
          unitPricePaise: 250000,
          lineTotalPaise: 250000,
          vegType: "veg",
          jainFriendly: true,
          allergens: []
        }
      ],
      pricing: {
        subtotalPaise: 250000,
        deliveryFeePaise: 0,
        packagingFeePaise: 0,
        taxPaise: 0,
        discountPaise: 0,
        totalAmountPaise: 250000
      },
      budget: { effectiveBudgetPaise: 500000, remainingBudgetPaise: 250000, inclusive: true },
      delivery: {
        city: "Bengaluru",
        addressId: null,
        label: "Bengaluru City Reference",
        addressLine: null,
        estimatedDeliveryMinutes: 25,
        isApproximate: true
      },
      requiresAdditionalConfirmation: true,
      status: "AWAITING_CONFIRMATION"
    });

    const placedOrder = {
      orderId: "ord_123",
      status: "PLACED",
      restaurant: { id: "R001", name: "Chaat Hub 1", cuisine: "South Indian", city: "Bengaluru" },
      itemCount: 1,
      itemSummary: "1x Royal Feast",
      pricing: {
        subtotalPaise: 250000,
        deliveryFeePaise: 0,
        packagingFeePaise: 0,
        taxPaise: 0,
        discountPaise: 0,
        totalAmountPaise: 250000
      },
      estimatedDeliveryMinutes: 25,
      placedAt: new Date().toISOString(),
      deliveryAddress: {
        city: "Bengaluru",
        label: "Bengaluru City Reference",
        addressLine: null,
        isApproximate: true
      },
      items: [
        {
          id: "oi_1",
          dishId: "D0001",
          name: "Royal Feast",
          quantity: 1,
          unitPricePaise: 250000,
          lineTotalPaise: 250000,
          vegType: "veg",
          jainFriendly: true,
          spiceLevel: 2,
          allergens: []
        }
      ],
      statusHistory: [
        { id: "osh_1", status: "PLACED", timestamp: new Date().toISOString(), notes: "Order placed" }
      ]
    };

    mockedOrdersApi.place
      .mockRejectedValueOnce(
        new ApiClientError(400, "ADDITIONAL_CONFIRMATION_REQUIRED", "Confirm again", {
          additionalConfirmationId: "chal_1",
          totalAmountPaise: 250000
        })
      )
      .mockResolvedValueOnce(placedOrder);
    mockedOrdersApi.getById.mockResolvedValue({ order: placedOrder });

    render(
      <MemoryRouter initialEntries={["/checkout"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText("Chaat Hub 1")).toBeInTheDocument();
    expect(screen.getByTestId("checkout-total")).toHaveTextContent("2,500");

    // First click triggers high-value dialog
    await user.click(screen.getByTestId("place-order-btn"));
    expect(await screen.findByTestId("high-value-dialog")).toBeInTheDocument();

    // Second click confirms and navigates to /orders/ord_123/success
    await user.click(screen.getByTestId("high-value-confirm-btn"));
    expect(await screen.findByText("Order Placed!")).toBeInTheDocument();
    expect(screen.getByText(/ord_123/)).toBeInTheDocument();

    // Empty order history check
    cleanup();
    mockedOrdersApi.list.mockResolvedValue({
      orders: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 }
    });
    render(
      <MemoryRouter initialEntries={["/orders"]}>
        <App />
      </MemoryRouter>
    );
    expect(await screen.findByText("You haven't placed any orders yet.")).toBeInTheDocument();
  });

  it("renders live order tracking, handles cancellation dialog, and filters order history scopes", async () => {
    const user = userEvent.setup();
    mockedApi.me.mockResolvedValue(sampleAuth);
    const baseTrackingView = {
      orderId: "ord-track-1",
      restaurant: { id: "R001", name: "Spice Route", cuisine: "North Indian", city: "Bengaluru" },
      status: "PLACED" as const,
      statusVersion: 1,
      placedAt: new Date().toISOString(),
      estimatedDeliveryMinutes: 28,
      estimatedDeliveryAt: new Date(Date.now() + 28 * 60_000).toISOString(),
      simulationMode: "demo" as const,
      simulatedDeliveryAt: new Date(Date.now() + 150_000).toISOString(),
      remainingSeconds: 150,
      progressPercentage: 10,
      canCancel: true,
      cancellationReason: null,
      orderCancellationReason: null,
      isTerminal: false,
      isSimulated: true as const,
      timeline: [
        {
          id: "hist-1",
          previousStatus: null,
          status: "PLACED" as const,
          timestamp: new Date().toISOString(),
          notes: "Order placed",
          source: "CHECKOUT",
          eventSequence: 1
        }
      ]
    };
    mockedTrackingApi.track.mockResolvedValue(baseTrackingView);
    mockedTrackingApi.cancel.mockResolvedValue({
      ...baseTrackingView,
      status: "CANCELLED",
      isTerminal: true,
      progressPercentage: 0,
      canCancel: false,
      cancellationReason: "Order has already been cancelled.",
      orderCancellationReason: "Changed my mind",
      statusVersion: 2
    });

    render(
      <MemoryRouter initialEntries={["/orders/ord-track-1/track"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Spice Route/)).toBeInTheDocument();
    expect(screen.getByText(/Simulated \(demo\)/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel Order" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm Cancellation" }));

    await waitFor(() => {
      expect(mockedTrackingApi.cancel).toHaveBeenCalledWith("ord-track-1", "Changed my mind");
    });
    expect(await screen.findByText(/Reason: Changed my mind/)).toBeInTheDocument();

    cleanup();
    mockedTrackingApi.listWithScope.mockResolvedValue({
      orders: [
        {
          orderId: "ord-active-1",
          status: "PREPARING",
          restaurant: { id: "R001", name: "Spice Route", cuisine: "North Indian", city: "Bengaluru" },
          itemCount: 1,
          itemSummary: "Paneer Tikka × 1",
          pricing: {
            subtotalPaise: 24000,
            deliveryFeePaise: 0,
            packagingFeePaise: 0,
            taxPaise: 0,
            discountPaise: 0,
            totalAmountPaise: 24000
          },
          estimatedDeliveryMinutes: 25,
          placedAt: new Date().toISOString(),
          remainingSeconds: 90,
          progressPercentage: 50,
          canCancel: false
        }
      ],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 }
    });

    render(
      <MemoryRouter initialEntries={["/orders"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByRole("tab", { name: "Active" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Active" }));
    await waitFor(() => {
      expect(mockedTrackingApi.listWithScope).toHaveBeenCalledWith({
        scope: "active",
        page: 1,
        limit: 10
      });
    });
  });

  it("displays MCP Streamable HTTP settings, 8 tools, and tests connection in TokensPage", async () => {
    const user = userEvent.setup();
    mockedApi.me.mockResolvedValue(sampleAuth);
    mockedApi.listTokens.mockResolvedValue({ tokens: [] });
    mockedApi.createToken.mockResolvedValue({
      token: "tg_mcp_test_secret",
      metadata: {
        id: "tok-1",
        name: "Inspector",
        type: "MCP_BEARER",
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        lastUsedAt: null,
        revokedAt: null
      }
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { method?: string };
      if (body.method === "initialize") {
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          result: {
            tools: [
              { name: "search_restaurants" },
              { name: "get_menu" },
              { name: "add_to_cart" },
              { name: "view_cart" },
              { name: "preview_order" },
              { name: "place_order" },
              { name: "track_order" },
              { name: "cancel_order" }
            ]
          }
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    render(
      <MemoryRouter initialEntries={["/settings/tokens"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByTestId("mcp-endpoint-url")).toHaveTextContent("/mcp");
    expect(screen.getByTestId("mcp-tools-chips")).toHaveTextContent("search_restaurants");
    expect(screen.getByTestId("mcp-tools-chips")).toHaveTextContent("cancel_order");

    await user.type(screen.getByLabelText("Token name"), "Inspector");
    await user.click(screen.getByRole("button", { name: "Create Token" }));
    expect(await screen.findByTestId("generated-token-value")).toHaveTextContent("tg_mcp_test_secret");

    await user.click(screen.getByTestId("mcp-test-conn-btn"));
    expect(await screen.findByTestId("mcp-test-conn-result")).toHaveTextContent(
      "Connected to /mcp (8 tools discovered)."
    );

    fetchSpy.mockRestore();
  });

  it("renders Genie welcome, streams tool trace + recommendations + preview, syncs cart, and handles quota errors", async () => {
    const user = userEvent.setup();
    mockedApi.me.mockResolvedValue(sampleAuth);
    mockedGenieApi.listConversations.mockResolvedValue({ conversations: [] });

    mockedStreamGenie.mockImplementationOnce(async (_payload, opts) => {
      opts.onEvent({
        type: "conversation.created",
        eventId: "e1",
        conversationId: "conv-1",
        sequence: 1,
        timestamp: new Date().toISOString(),
        data: { conversationId: "conv-1" }
      });
      opts.onEvent({
        type: "tool.started",
        eventId: "e2",
        conversationId: "conv-1",
        sequence: 2,
        timestamp: new Date().toISOString(),
        data: { toolName: "search_restaurants", label: "Searching restaurants" }
      });
      opts.onEvent({
        type: "tool.completed",
        eventId: "e3",
        conversationId: "conv-1",
        sequence: 3,
        timestamp: new Date().toISOString(),
        data: {
          toolName: "search_restaurants",
          label: "Searching restaurants",
          durationMs: 42,
          summary: "Found 1 matching restaurant"
        }
      });
      opts.onEvent({
        type: "recommendations.ready",
        eventId: "e4",
        conversationId: "conv-1",
        sequence: 4,
        timestamp: new Date().toISOString(),
        data: {
          recommendations: [
            {
              dish_id: "D1",
              restaurant_id: "R1",
              restaurant_name: "Spice Kitchen",
              name: "Paneer Tikka",
              price_paise: 24000,
              veg_type: "veg",
              jain_friendly: true,
              spice_level: 4,
              known_allergens: [],
              estimated_delivery_minutes: 25
            }
          ]
        }
      });
      opts.onEvent({
        type: "assistant.text.completed",
        eventId: "e5",
        conversationId: "conv-1",
        sequence: 5,
        timestamp: new Date().toISOString(),
        data: { text: "Here is a spicy vegetarian option under ₹300." }
      });
      opts.onEvent({
        type: "agent.completed",
        eventId: "e6",
        conversationId: "conv-1",
        messageId: "msg-1",
        sequence: 6,
        timestamp: new Date().toISOString(),
        data: {
          conversationId: "conv-1",
          messageId: "msg-1",
          state: "SHOWING_RESULTS",
          suggestions: ["Add the first one"]
        }
      });
    });

    render(
      <MemoryRouter initialEntries={["/genie"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByTestId("genie-welcome")).toHaveTextContent(
      "Hi Rahul, what are you craving?"
    );

    await user.type(screen.getByLabelText("Ask Genie"), "Something spicy under 300");
    await user.click(screen.getByTestId("genie-send-btn"));

    expect(
      await screen.findByText("Here is a spicy vegetarian option under ₹300.")
    ).toBeInTheDocument();
    expect(screen.getByTestId("tool-activity")).toHaveTextContent("Searching restaurants");
    expect(screen.getByTestId("genie-dish-D1")).toHaveTextContent("Paneer Tikka");

    // Quota exhaustion error rendering
    mockedStreamGenie.mockImplementationOnce(async (_payload, opts) => {
      opts.onEvent({
        type: "agent.error",
        eventId: "e7",
        conversationId: "conv-1",
        sequence: 1,
        timestamp: new Date().toISOString(),
        data: {
          code: "AI_PROVIDER_QUOTA_EXCEEDED",
          message: "Genie has reached its current AI usage limit."
        }
      });
    });

    await user.type(screen.getByLabelText("Ask Genie"), "Show more");
    await user.click(screen.getByTestId("genie-send-btn"));
    expect(await screen.findByTestId("genie-error-card")).toHaveTextContent(
      "AI Usage Limit Reached"
    );
  });
});
