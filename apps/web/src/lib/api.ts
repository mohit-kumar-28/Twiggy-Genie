import type {
  AddressCreateRequest,
  AddressUpdateRequest,
  AuthUserResponse,
  CreateApiTokenRequest,
  HealthResponse,
  LoginRequest,
  ProfileUpdateRequest,
  RegisterRequest
} from "@twiggy-genie/shared";

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
  };
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface AddressRecord {
  id: string;
  userId: string;
  label: string;
  addressLine: string;
  city: string;
  latitude: number;
  longitude: number;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TokenMetadata {
  id: string;
  name: string | null;
  type: "MCP_BEARER" | "EVAL";
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {})
    },
    ...init
  });

  const body = (await response.json()) as ApiSuccess<T> | ApiErrorBody;
  if (!response.ok || !("success" in body) || !body.success) {
    const errBody = body as ApiErrorBody;
    throw new ApiClientError(
      response.status,
      errBody?.error?.code ?? "REQUEST_FAILED",
      errBody?.error?.message ?? "Request failed."
    );
  }
  return body.data;
}

export const api = {
  async getHealth(): Promise<HealthResponse> {
    const res = await fetch("/health", { credentials: "include" });
    return (await res.json()) as HealthResponse;
  },

  register(payload: RegisterRequest): Promise<AuthUserResponse> {
    return requestJson<AuthUserResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  },

  login(payload: LoginRequest): Promise<AuthUserResponse> {
    return requestJson<AuthUserResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  },

  me(): Promise<AuthUserResponse> {
    return requestJson<AuthUserResponse>("/api/auth/me");
  },

  logout(): Promise<{ loggedOut: boolean }> {
    return requestJson<{ loggedOut: boolean }>("/api/auth/logout", {
      method: "POST"
    });
  },

  getProfile(): Promise<AuthUserResponse> {
    return requestJson<AuthUserResponse>("/api/profile");
  },

  updateProfile(payload: ProfileUpdateRequest): Promise<AuthUserResponse> {
    return requestJson<AuthUserResponse>("/api/profile", {
      method: "PATCH",
      body: JSON.stringify(payload)
    });
  },

  listAddresses(): Promise<{ addresses: AddressRecord[] }> {
    return requestJson<{ addresses: AddressRecord[] }>("/api/addresses");
  },

  createAddress(payload: AddressCreateRequest): Promise<{ address: AddressRecord }> {
    return requestJson<{ address: AddressRecord }>("/api/addresses", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  },

  updateAddress(
    id: string,
    payload: AddressUpdateRequest
  ): Promise<{ address: AddressRecord }> {
    return requestJson<{ address: AddressRecord }>(`/api/addresses/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    });
  },

  deleteAddress(id: string): Promise<{ deleted: boolean }> {
    return requestJson<{ deleted: boolean }>(`/api/addresses/${id}`, {
      method: "DELETE"
    });
  },

  setDefaultAddress(id: string): Promise<{ address: AddressRecord }> {
    return requestJson<{ address: AddressRecord }>(`/api/addresses/${id}/default`, {
      method: "PATCH"
    });
  },

  listTokens(): Promise<{ tokens: TokenMetadata[] }> {
    return requestJson<{ tokens: TokenMetadata[] }>("/api/tokens");
  },

  createToken(
    payload: CreateApiTokenRequest
  ): Promise<{ token: string; metadata: TokenMetadata }> {
    return requestJson<{ token: string; metadata: TokenMetadata }>("/api/tokens", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  },

  revokeToken(id: string): Promise<{ revoked: boolean }> {
    return requestJson<{ revoked: boolean }>(`/api/tokens/${id}`, {
      method: "DELETE"
    });
  }
};

export interface EligibilityReasonView {
  code: string;
  message: string;
}

export interface DishView {
  id: string;
  restaurantId: string;
  name: string;
  category: string | null;
  price: number;
  pricePaise: number;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  spiceLabel: string;
  allergens: string[];
  prepTimeMinutes: number;
  estimatedDeliveryMinutes: number;
  travelTimeMinutes: number;
  rating: number;
  isAvailable: boolean;
  eligibility: {
    eligible: boolean;
    reasons: EligibilityReasonView[];
  };
}

export interface RestaurantSummaryView {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  priceBand: number;
  openHours: string;
  closingHours: string;
  isOvernight: boolean;
  isOpen: boolean;
  isTemporarilyClosed: boolean;
  nextOpeningTime: string | null;
  distanceKm: number;
  isApproximateLocation: boolean;
  estimatedDeliveryMinutes: number;
  minimumPrice: number | null;
  matchingDishCount: number;
  availableDietaryCategories: string[];
  matchingDishes: DishView[];
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface RecommendationSection {
  id: string;
  title: string;
  items: Array<{
    dish: DishView;
    restaurant: {
      id: string;
      name: string;
      cuisine: string;
      city: string;
      rating: number;
      distanceKm: number;
      isOpen: boolean;
    };
    reason: string;
  }>;
}

export interface DiscoveryFiltersMetadata {
  city: string;
  cuisines: string[];
  dietaryCategories: Array<{ value: string; label: string; description: string }>;
  allergens: Array<{ value: string; label: string }>;
  spiceLevels: Array<{ level: number; label: string }>;
  priceRange: { minRupees: number; maxRupees: number };
  ratingRange: { min: number; max: number };
  sortOptions: string[];
}

function buildQueryString(params: Record<string, unknown>): string {
  const qs = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val === undefined || val === null || val === "") continue;
    if (Array.isArray(val)) {
      if (val.length > 0) qs.set(key, val.join(","));
    } else {
      qs.set(key, String(val));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : "";
}

export const discoveryApi = {
  getRestaurants(params: Record<string, unknown>, signal?: AbortSignal) {
    return requestJson<{
      restaurants: RestaurantSummaryView[];
      pagination: PaginationMeta;
      deliveryContext: { city: string; isApproximate: boolean; label: string };
    }>(`/api/restaurants${buildQueryString(params)}`, { signal });
  },

  getRestaurantDetails(restaurantId: string, addressId?: string) {
    return requestJson<{
      restaurant: RestaurantSummaryView & {
        isOutsideDeliveryCity: boolean;
        openingTime: string | null;
        eligibleMenuItemCount: number;
        minimumEligiblePrice: number | null;
      };
    }>(`/api/restaurants/${encodeURIComponent(restaurantId)}${buildQueryString({ addressId })}`);
  },

  getRestaurantMenu(
    restaurantId: string,
    params: Record<string, unknown>,
    signal?: AbortSignal
  ) {
    return requestJson<{
      restaurant: {
        id: string;
        name: string;
        cuisine: string;
        city: string;
        rating: number;
        openHours: string;
        closingHours: string;
        isOvernight: boolean;
        isOpen: boolean;
        nextOpeningTime: string | null;
        distanceKm: number;
      };
      dishes: DishView[];
      pagination: PaginationMeta;
    }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu${buildQueryString(params)}`, {
      signal
    });
  },

  searchDishes(params: Record<string, unknown>, signal?: AbortSignal) {
    return requestJson<{
      dishes: Array<
        DishView & {
          restaurant: {
            id: string;
            name: string;
            cuisine: string;
            city: string;
            rating: number;
            isOpen: boolean;
            distanceKm: number;
          };
        }
      >;
      pagination: PaginationMeta;
      deliveryContext: { city: string; isApproximate: boolean; label: string };
    }>(`/api/dishes/search${buildQueryString(params)}`, { signal });
  },

  getRecommendations(params: Record<string, unknown> = {}) {
    return requestJson<{ sections: RecommendationSection[] }>(
      `/api/discovery/recommendations${buildQueryString(params)}`
    );
  },

  getFilters(city?: string) {
    return requestJson<DiscoveryFiltersMetadata>(
      `/api/discovery/filters${buildQueryString({ city })}`
    );
  }
};
