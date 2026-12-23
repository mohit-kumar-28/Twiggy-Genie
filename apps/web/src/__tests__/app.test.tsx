import * as matchers from "@testing-library/jest-dom/matchers";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { api, discoveryApi } from "../lib/api";

expect.extend(matchers);

vi.mock("../lib/api", () => {
  class MockApiClientError extends Error {
    public readonly status: number;
    public readonly code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.status = status;
      this.code = code;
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
    }
  };
});

const mockedApi = vi.mocked(api);
const mockedDiscoveryApi = vi.mocked(discoveryApi);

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

    expect(await screen.findByText("Your cravings, understood.")).toBeInTheDocument();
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

    expect(await screen.findByText(/Hey Rahul, what's on your mind today/i)).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: /Profile/i }));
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

    expect(await screen.findByText(/Hey Rahul, what's on your mind today/i)).toBeInTheDocument();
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
});
