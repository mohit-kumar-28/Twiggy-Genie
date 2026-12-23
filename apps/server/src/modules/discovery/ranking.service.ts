import type { SortBy, SortOrder } from "@twiggy-genie/shared";

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function paginateArray<T>(
  items: readonly T[],
  page: number,
  limit: number
): { items: T[]; pagination: PaginationMeta } {
  const safePage = Math.max(1, page);
  const safeLimit = Math.min(50, Math.max(1, limit));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const start = (safePage - 1) * safeLimit;
  return {
    items: items.slice(start, start + safeLimit),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages
    }
  };
}

/**
 * Computes text relevance score (exact match > prefix match > substring match).
 */
export function computeTextRelevance(query: string | undefined, ...fields: string[]): number {
  if (!query || !query.trim()) return 0;
  const needle = query.trim().toLowerCase().replace(/\s+/g, " ");
  let best = 0;

  for (const raw of fields) {
    const hay = raw.toLowerCase().replace(/\s+/g, " ");
    if (hay === needle) {
      best = Math.max(best, 100);
    } else if (hay.startsWith(needle)) {
      best = Math.max(best, 75);
    } else if (hay.includes(needle)) {
      best = Math.max(best, 50);
    } else {
      const tokens = needle.split(" ");
      const matched = tokens.filter((t) => hay.includes(t)).length;
      if (matched === tokens.length) {
        best = Math.max(best, 40);
      } else if (matched > 0) {
        best = Math.max(best, 10 * matched);
      }
    }
  }
  return best;
}

export interface RankableRestaurant {
  id: string;
  isCurrentlyOpen: boolean;
  relevanceScore: number;
  rating: number;
  minimumPricePaise: number;
  estimatedDeliveryMinutes: number;
  distanceKm: number;
}

export function sortRestaurants<T extends RankableRestaurant>(
  items: T[],
  sortBy: SortBy,
  sortOrder?: SortOrder
): T[] {
  const dir = sortOrder === "asc" ? 1 : -1;

  return [...items].sort((a, b) => {
    // Open restaurants always rank ahead of closed ones in relevance sort
    if (sortBy === "relevance") {
      if (a.isCurrentlyOpen !== b.isCurrentlyOpen) return a.isCurrentlyOpen ? -1 : 1;
      if (b.relevanceScore !== a.relevanceScore) return b.relevanceScore - a.relevanceScore;
      if (a.estimatedDeliveryMinutes !== b.estimatedDeliveryMinutes) {
        return a.estimatedDeliveryMinutes - b.estimatedDeliveryMinutes;
      }
      if (b.rating !== a.rating) return b.rating - a.rating;
      if (a.minimumPricePaise !== b.minimumPricePaise) {
        return a.minimumPricePaise - b.minimumPricePaise;
      }
      return a.id.localeCompare(b.id);
    }

    let cmp = 0;
    switch (sortBy) {
      case "rating":
        cmp = (a.rating - b.rating) * dir;
        break;
      case "price":
        cmp = (a.minimumPricePaise - b.minimumPricePaise) * (sortOrder ? dir : 1);
        break;
      case "deliveryTime":
        cmp = (a.estimatedDeliveryMinutes - b.estimatedDeliveryMinutes) * (sortOrder ? dir : 1);
        break;
      case "distance":
        cmp = (a.distanceKm - b.distanceKm) * (sortOrder ? dir : 1);
        break;
      case "spiceLevel":
        cmp = (b.rating - a.rating);
        break;
    }

    return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
  });
}

export interface RankableDish {
  id: string;
  eligible: boolean;
  isCurrentlyOpen: boolean;
  relevanceScore: number;
  rating: number;
  pricePaise: number;
  estimatedDeliveryMinutes: number;
  distanceKm: number;
  spiceLevel: number;
}

export function sortDishes<T extends RankableDish>(
  items: T[],
  sortBy: SortBy,
  sortOrder?: SortOrder
): T[] {
  const dir = sortOrder === "asc" ? 1 : -1;

  return [...items].sort((a, b) => {
    if (sortBy === "relevance") {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      if (a.isCurrentlyOpen !== b.isCurrentlyOpen) return a.isCurrentlyOpen ? -1 : 1;
      if (b.relevanceScore !== a.relevanceScore) return b.relevanceScore - a.relevanceScore;
      if (a.estimatedDeliveryMinutes !== b.estimatedDeliveryMinutes) {
        return a.estimatedDeliveryMinutes - b.estimatedDeliveryMinutes;
      }
      if (b.rating !== a.rating) return b.rating - a.rating;
      if (a.pricePaise !== b.pricePaise) return a.pricePaise - b.pricePaise;
      return a.id.localeCompare(b.id);
    }

    let cmp = 0;
    switch (sortBy) {
      case "rating":
        cmp = (a.rating - b.rating) * dir;
        break;
      case "price":
        cmp = (a.pricePaise - b.pricePaise) * (sortOrder ? dir : 1);
        break;
      case "deliveryTime":
        cmp = (a.estimatedDeliveryMinutes - b.estimatedDeliveryMinutes) * (sortOrder ? dir : 1);
        break;
      case "distance":
        cmp = (a.distanceKm - b.distanceKm) * (sortOrder ? dir : 1);
        break;
      case "spiceLevel":
        cmp = (a.spiceLevel - b.spiceLevel) * dir;
        break;
    }

    return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
  });
}
