import { Suspense, lazy, type ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { Skeleton, ToastProvider } from "./components/ui";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { CartProvider } from "./context/CartContext";
import { ThemeProvider } from "./context/ThemeContext";
import { DiscoverPage } from "./pages/DiscoverPage";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { WelcomePage } from "./pages/WelcomePage";

const GeniePage = lazy(() => import("./pages/GeniePage").then((m) => ({ default: m.GeniePage })));
const SearchPage = lazy(() => import("./pages/SearchPage").then((m) => ({ default: m.SearchPage })));
const RestaurantMenuPage = lazy(() =>
  import("./pages/RestaurantMenuPage").then((m) => ({ default: m.RestaurantMenuPage }))
);
const CartPage = lazy(() => import("./pages/CartPage").then((m) => ({ default: m.CartPage })));
const CheckoutPage = lazy(() =>
  import("./pages/CheckoutPage").then((m) => ({ default: m.CheckoutPage }))
);
const OrdersPage = lazy(() => import("./pages/OrdersPage").then((m) => ({ default: m.OrdersPage })));
const OrderSuccessPage = lazy(() =>
  import("./pages/OrderSuccessPage").then((m) => ({ default: m.OrderSuccessPage }))
);
const OrderTrackingPage = lazy(() =>
  import("./pages/OrderTrackingPage").then((m) => ({ default: m.OrderTrackingPage }))
);
const OrderDetailsPage = lazy(() =>
  import("./pages/OrderDetailsPage").then((m) => ({ default: m.OrderDetailsPage }))
);
const ProfilePage = lazy(() =>
  import("./pages/ProfilePage").then((m) => ({ default: m.ProfilePage }))
);
const AddressesPage = lazy(() =>
  import("./pages/AddressesPage").then((m) => ({ default: m.AddressesPage }))
);
const TokensPage = lazy(() => import("./pages/TokensPage").then((m) => ({ default: m.TokensPage })));
const PreferencesPage = lazy(() =>
  import("./pages/PreferencesPage").then((m) => ({ default: m.PreferencesPage }))
);
const GroupsPage = lazy(() => import("./pages/GroupsPage").then((m) => ({ default: m.GroupsPage })));
const GroupOrderPage = lazy(() =>
  import("./pages/GroupOrderPage").then((m) => ({ default: m.GroupOrderPage }))
);
const GroupJoinPage = lazy(() =>
  import("./pages/GroupJoinPage").then((m) => ({ default: m.GroupJoinPage }))
);

function RouteLoading() {
  return (
    <div className="container" style={{ paddingTop: "2rem" }} role="status" aria-label="Loading session">
      <div className="card" style={{ display: "grid", gap: "0.75rem", maxWidth: 460, margin: "2rem auto" }}>
        <Skeleton height={22} width="55%" />
        <Skeleton height={14} width="85%" />
        <Skeleton height={14} width="70%" />
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { auth, loading } = useAuth();
  if (loading) return <RouteLoading />;
  if (!auth) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function GuestRoute({ children }: { children: ReactNode }) {
  const { auth, loading } = useAuth();
  if (loading) return <RouteLoading />;
  if (auth) return <Navigate to="/discover" replace />;
  return <>{children}</>;
}

export function AppRoutes() {
  return (
    <Layout>
      <Suspense fallback={<RouteLoading />}>
        <Routes>
        <Route path="/" element={<WelcomePage />} />
        <Route
          path="/register"
          element={
            <GuestRoute>
              <RegisterPage />
            </GuestRoute>
          }
        />
        <Route
          path="/login"
          element={
            <GuestRoute>
              <LoginPage />
            </GuestRoute>
          }
        />
        <Route
          path="/genie"
          element={
            <ProtectedRoute>
              <GeniePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/genie/:conversationId"
          element={
            <ProtectedRoute>
              <GeniePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/discover"
          element={
            <ProtectedRoute>
              <DiscoverPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/search"
          element={
            <ProtectedRoute>
              <SearchPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/restaurants/:restaurantId"
          element={
            <ProtectedRoute>
              <RestaurantMenuPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/cart"
          element={
            <ProtectedRoute>
              <CartPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/checkout"
          element={
            <ProtectedRoute>
              <CheckoutPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders"
          element={
            <ProtectedRoute>
              <OrdersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders/:orderId/success"
          element={
            <ProtectedRoute>
              <OrderSuccessPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders/:orderId/track"
          element={
            <ProtectedRoute>
              <OrderTrackingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders/:orderId"
          element={
            <ProtectedRoute>
              <OrderDetailsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/addresses"
          element={
            <ProtectedRoute>
              <AddressesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/tokens"
          element={
            <ProtectedRoute>
              <TokensPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/preferences"
          element={
            <ProtectedRoute>
              <PreferencesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/groups"
          element={
            <ProtectedRoute>
              <GroupsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/groups/:groupId"
          element={
            <ProtectedRoute>
              <GroupOrderPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/group/join/:inviteToken"
          element={
            <ProtectedRoute>
              <GroupJoinPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
    </Layout>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <AppRoutes />
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
