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
    details?: Record<string, unknown>;
  };
}

export class ApiClientError extends Error {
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
      errBody?.error?.message ?? "Request failed.",
      errBody?.error?.details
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

import type {
  AddCartItemRequest,
  CartView,
  SubstituteCartItemRequest
} from "@twiggy-genie/shared";

export const cartApi = {
  getCart() {
    return requestJson<{ cart: CartView }>("/api/cart");
  },

  addItem(payload: AddCartItemRequest) {
    return requestJson<{ cart: CartView }>("/api/cart/items", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  },

  updateItem(itemId: string, quantity: number) {
    return requestJson<{ cart: CartView }>(`/api/cart/items/${encodeURIComponent(itemId)}`, {
      method: "PATCH",
      body: JSON.stringify({ quantity })
    });
  },

  removeItem(itemId: string) {
    return requestJson<{ cart: CartView }>(`/api/cart/items/${encodeURIComponent(itemId)}`, {
      method: "DELETE"
    });
  },

  clearCart() {
    return requestJson<{ cart: CartView }>("/api/cart", {
      method: "DELETE"
    });
  },

  substituteItem(payload: SubstituteCartItemRequest) {
    return requestJson<{ cart: CartView }>("/api/cart/substitute", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }
};

import type {
  OrderDetailView,
  OrderPreviewRequest,
  OrderPreviewResponse,
  OrderSummaryView,
  PlaceOrderRequest
} from "@twiggy-genie/shared";

export const ordersApi = {
  preview(payload: OrderPreviewRequest = {}) {
    return requestJson<OrderPreviewResponse>("/api/orders/preview", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  },

  place(payload: PlaceOrderRequest) {
    return requestJson<OrderDetailView>("/api/orders", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  },

  list(params: { status?: string; page?: number; limit?: number } = {}) {
    return requestJson<{
      orders: OrderSummaryView[];
      pagination: PaginationMeta;
    }>(`/api/orders${buildQueryString(params)}`);
  },

  getById(orderId: string) {
    return requestJson<{ order: OrderDetailView }>(
      `/api/orders/${encodeURIComponent(orderId)}`
    );
  }
};

import type { OrderTrackingView } from "@twiggy-genie/shared";

export interface ActiveOrderSummary extends OrderSummaryView {
  remainingSeconds: number;
  progressPercentage: number;
  canCancel: boolean;
}

export const trackingApi = {
  listWithScope(params: {
    scope?: "all" | "active" | "delivered" | "cancelled";
    status?: string;
    page?: number;
    limit?: number;
  } = {}) {
    return requestJson<{
      orders: ActiveOrderSummary[];
      pagination: PaginationMeta;
    }>(`/api/orders${buildQueryString(params)}`);
  },

  track(orderId: string) {
    return requestJson<OrderTrackingView>(
      `/api/orders/${encodeURIComponent(orderId)}/track`
    );
  },

  cancel(orderId: string, reason: string) {
    return requestJson<OrderTrackingView>(
      `/api/orders/${encodeURIComponent(orderId)}/cancel`,
      {
        method: "POST",
        body: JSON.stringify({ reason })
      }
    );
  }
};

export interface PreferenceSettingsView {
  memoryEnabled: boolean;
  personalizationEnabled: boolean;
  preferredLanguage: "auto" | "en" | "hinglish" | "hi";
  voiceRepliesEnabled: boolean;
  voicePreferredName: string | null;
  voiceSpeechRate: number;
  contextualSuggestionsEnabled: boolean;
  weatherSuggestionsEnabled: boolean;
}

export const preferencesApi = {
  getSettings() {
    return requestJson<PreferenceSettingsView>("/api/preferences");
  },
  updateSettings(data: Partial<PreferenceSettingsView>) {
    return requestJson<PreferenceSettingsView>("/api/preferences", {
      method: "PATCH",
      body: JSON.stringify(data)
    });
  },
  getSummary() {
    return requestJson<{
      memoryEnabled: boolean;
      deliveredOrderCount: number;
      frequentDishes: Array<{
        dishId: string;
        dishName: string;
        restaurantName: string;
        orderCount: number;
        currentPricePaise: number;
        isCurrentlyEligible: boolean;
      }>;
      preferredCuisines: Array<{ cuisine: string; orderCount: number }>;
      lastDeliveredOrder: {
        orderId: string;
        restaurantName: string;
        totalAmountPaise: number;
        items: Array<{ dishName: string; quantity: number }>;
      } | null;
      favorites: {
        dishes: Array<{ dishId: string; name: string; restaurantName: string; pricePaise: number }>;
        restaurants: Array<{ restaurantId: string; name: string; city: string; cuisine: string }>;
      };
    }>("/api/preferences/summary");
  },
  prepareReorder(orderId?: string) {
    return requestJson<{ cart: unknown }>("/api/preferences/reorder", {
      method: "POST",
      body: JSON.stringify(orderId ? { orderId } : {})
    });
  },
  resetMemory() {
    return requestJson<PreferenceSettingsView>("/api/preferences/reset-memory", {
      method: "POST",
      body: JSON.stringify({ confirm: true })
    });
  },
  addFavoriteRestaurant(restaurantId: string) {
    return requestJson<{ id: string }>("/api/preferences/favorites/restaurants", {
      method: "POST",
      body: JSON.stringify({ restaurantId })
    });
  },
  removeFavoriteRestaurant(restaurantId: string) {
    return requestJson<{ success: boolean }>(
      `/api/preferences/favorites/restaurants/${encodeURIComponent(restaurantId)}`,
      { method: "DELETE" }
    );
  },
  addFavoriteDish(dishId: string) {
    return requestJson<{ id: string }>("/api/preferences/favorites/dishes", {
      method: "POST",
      body: JSON.stringify({ dishId })
    });
  },
  removeFavoriteDish(dishId: string) {
    return requestJson<{ success: boolean }>(
      `/api/preferences/favorites/dishes/${encodeURIComponent(dishId)}`,
      { method: "DELETE" }
    );
  }
};

export interface GroupOrderDetailView {
  id: string;
  name: string;
  status: "OPEN" | "LOCKED" | "ORDERED" | "CANCELLED" | "EXPIRED";
  version: number;
  myRole: "HOST" | "MEMBER";
  myMemberId: string;
  restaurant: { id: string; name: string; city: string; cuisine: string };
  groupBudgetPaise: number | null;
  finalOrderId: string | null;
  pricing: {
    subtotalPaise: number;
    deliveryFeePaise: number;
    packagingFeePaise: number;
    taxPaise: number;
    totalAmountPaise: number;
  };
  members: Array<{
    memberId: string;
    displayName: string;
    role: "HOST" | "MEMBER";
    readyAt: string | null;
    subtotalPaise: number;
    allocatedTotalPaise: number;
  }>;
  items: Array<{
    id: string;
    memberId: string;
    memberName: string;
    isMine: boolean;
    dishId: string;
    dishName: string;
    quantity: number;
    unitPricePaise: number;
    lineTotalPaise: number;
  }>;
}

export const groupsApi = {
  list() {
    return requestJson<{
      groups: Array<{
        id: string;
        name: string;
        role: "HOST" | "MEMBER";
        status: string;
        restaurant: { id: string; name: string; city: string };
        participantCount: number;
        subtotalPaise: number;
      }>;
    }>("/api/groups");
  },
  create(data: { name: string; restaurantId: string; groupBudgetRupees?: number }) {
    return requestJson<GroupOrderDetailView>("/api/groups", {
      method: "POST",
      body: JSON.stringify(data)
    });
  },
  get(groupId: string) {
    return requestJson<GroupOrderDetailView>(`/api/groups/${encodeURIComponent(groupId)}`);
  },
  createInvite(groupId: string) {
    return requestJson<{ inviteId: string; inviteToken: string; inviteUrl: string }>(
      `/api/groups/${encodeURIComponent(groupId)}/invites`,
      { method: "POST", body: JSON.stringify({}) }
    );
  },
  getInvitePreview(token: string) {
    return requestJson<{
      groupId: string;
      groupName: string;
      hostDisplayName: string;
      restaurant: { id: string; name: string; city: string; cuisine: string };
      participantCount: number;
      maxParticipants: number;
    }>(`/api/groups/invite/${encodeURIComponent(token)}`);
  },
  join(inviteToken: string) {
    return requestJson<GroupOrderDetailView>("/api/groups/join", {
      method: "POST",
      body: JSON.stringify({ inviteToken })
    });
  },
  addItem(groupId: string, dishId: string, quantity = 1) {
    return requestJson<GroupOrderDetailView>(`/api/groups/${encodeURIComponent(groupId)}/items`, {
      method: "POST",
      body: JSON.stringify({ dishId, quantity })
    });
  },
  lock(groupId: string) {
    return requestJson<GroupOrderDetailView>(`/api/groups/${encodeURIComponent(groupId)}/lock`, {
      method: "POST"
    });
  },
  unlock(groupId: string) {
    return requestJson<GroupOrderDetailView>(`/api/groups/${encodeURIComponent(groupId)}/unlock`, {
      method: "POST"
    });
  },
  preview(groupId: string) {
    return requestJson<{
      confirmationId: string;
      pricing: { totalAmountPaise: number };
      requiresAdditionalConfirmation: boolean;
    }>(`/api/groups/${encodeURIComponent(groupId)}/preview`, { method: "POST" });
  },
  place(groupId: string, confirmationId: string, additionalConfirmationId?: string) {
    return requestJson<{ orderId: string; status: string }>(
      `/api/groups/${encodeURIComponent(groupId)}/place`,
      {
        method: "POST",
        body: JSON.stringify({ confirmationId, additionalConfirmationId })
      }
    );
  }
};

export const contextApi = {
  getContext(city?: string) {
    return requestJson<{
      city: string;
      mealPeriod: string;
      mealLabel: string;
      weatherAvailable: boolean;
      weather: { temperatureC: number; condition: string; attribution: string } | null;
    }>(`/api/discovery/context${buildQueryString({ city })}`);
  }
};
