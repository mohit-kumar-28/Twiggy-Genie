import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";
import type { AddCartItemRequest, CartView } from "@twiggy-genie/shared";
import { ApiClientError, cartApi } from "../lib/api";
import { useAuth } from "./AuthContext";

export interface RestaurantConflictState {
  message: string;
  currentRestaurantName: string;
  attemptedRestaurantName: string;
  pendingPayload: AddCartItemRequest;
}

interface CartContextValue {
  cart: CartView | null;
  itemCount: number;
  loading: boolean;
  mutating: boolean;
  error: string | null;
  drawerOpen: boolean;
  conflict: RestaurantConflictState | null;
  refreshCart: () => Promise<void>;
  addItem: (payload: AddCartItemRequest) => Promise<boolean>;
  updateQuantity: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  resolveConflictReplace: () => Promise<void>;
  dismissConflict: () => void;
  clearError: () => void;
  openDrawer: () => void;
  closeDrawer: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const { auth } = useAuth();
  const [cart, setCart] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [conflict, setConflict] = useState<RestaurantConflictState | null>(null);

  const refreshCart = useCallback(async () => {
    if (!auth) {
      setCart(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await cartApi.getCart();
      setCart(res.cart);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load cart.");
    } finally {
      setLoading(false);
    }
  }, [auth]);

  useEffect(() => {
    if (auth) {
      void refreshCart();
    } else {
      setCart(null);
      setError(null);
      setConflict(null);
      setDrawerOpen(false);
    }
  }, [auth, refreshCart]);

  const addItem = useCallback(async (payload: AddCartItemRequest): Promise<boolean> => {
    setMutating(true);
    setError(null);
    try {
      const res = await cartApi.addItem(payload);
      setCart(res.cart);
      setConflict(null);
      return true;
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "CART_RESTAURANT_CONFLICT") {
        const current = err.details?.currentRestaurant as { name?: string } | undefined;
        const attempted = err.details?.attemptedRestaurant as { name?: string } | undefined;
        setConflict({
          message: err.message,
          currentRestaurantName: current?.name ?? "current restaurant",
          attemptedRestaurantName: attempted?.name ?? "new restaurant",
          pendingPayload: payload
        });
      } else {
        setError(err instanceof ApiClientError ? err.message : "Failed to add item to cart.");
      }
      return false;
    } finally {
      setMutating(false);
    }
  }, []);

  const updateQuantity = useCallback(async (itemId: string, quantity: number) => {
    setMutating(true);
    setError(null);
    try {
      const res = await cartApi.updateItem(itemId, quantity);
      setCart(res.cart);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to update quantity.");
    } finally {
      setMutating(false);
    }
  }, []);

  const removeItem = useCallback(async (itemId: string) => {
    setMutating(true);
    setError(null);
    try {
      const res = await cartApi.removeItem(itemId);
      setCart(res.cart);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to remove item.");
    } finally {
      setMutating(false);
    }
  }, []);

  const clearCart = useCallback(async () => {
    setMutating(true);
    setError(null);
    try {
      const res = await cartApi.clearCart();
      setCart(res.cart);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to clear cart.");
    } finally {
      setMutating(false);
    }
  }, []);

  const resolveConflictReplace = useCallback(async () => {
    if (!conflict) return;
    await addItem({ ...conflict.pendingPayload, replaceCart: true });
  }, [conflict, addItem]);

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      itemCount: cart?.itemCount ?? 0,
      loading,
      mutating,
      error,
      drawerOpen,
      conflict,
      refreshCart,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      resolveConflictReplace,
      dismissConflict: () => setConflict(null),
      clearError: () => setError(null),
      openDrawer: () => setDrawerOpen(true),
      closeDrawer: () => setDrawerOpen(false)
    }),
    [
      cart,
      loading,
      mutating,
      error,
      drawerOpen,
      conflict,
      refreshCart,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      resolveConflictReplace
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used inside CartProvider.");
  }
  return ctx;
}
