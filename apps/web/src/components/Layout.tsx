import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { Compass, Heart, KeyRound, LogOut, MapPin, Receipt, Search, ShoppingBag, Sparkles, User, Users, UtensilsCrossed } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { api } from "../lib/api";
import { CartDrawer } from "./CartDrawer";
import { OrderNotifications } from "./OrderNotifications";
import { RestaurantConflictDialog } from "./RestaurantConflictDialog";

export function Layout({ children }: { children: ReactNode }) {
  const { auth, logout } = useAuth();
  const { itemCount, openDrawer } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const isGenieRoute = location.pathname.startsWith("/genie");
  const [healthStatus, setHealthStatus] = useState<"ok" | "degraded" | "error">("ok");

  useEffect(() => {
    let active = true;
    api
      .getHealth()
      .then((res) => {
        if (active) setHealthStatus(res.status === "ok" ? "ok" : "degraded");
      })
      .catch(() => {
        if (active) setHealthStatus("error");
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div>
      <header className="app-header">
        <div className="header-inner">
          <Link to="/" className="brand-link">
            <span className="brand-icon" aria-hidden="true">
              <UtensilsCrossed size={18} />
            </span>
            <span>Twiggy Genie</span>
          </Link>

          <nav className="nav-links" aria-label="Main navigation">
            {auth ? (
              <>
                <NavLink to="/genie" className="nav-link nav-link-genie" data-testid="nav-ask-genie">
                  <Sparkles size={15} />
                  <span>Ask Genie</span>
                </NavLink>
                <NavLink to="/discover" className="nav-link">
                  <Compass size={16} />
                  <span>Discover</span>
                </NavLink>
                <NavLink to="/groups" className="nav-link">
                  <Users size={16} />
                  <span>Groups</span>
                </NavLink>
                <NavLink to="/preferences" className="nav-link">
                  <Heart size={16} />
                  <span>Preferences</span>
                </NavLink>
                <NavLink to="/search" className="nav-link">
                  <Search size={16} />
                  <span>Search</span>
                </NavLink>
                <NavLink to="/orders" className="nav-link">
                  <Receipt size={16} />
                  <span>Orders</span>
                </NavLink>
                <NavLink to="/profile" className="nav-link">
                  <User size={16} />
                  <span>Profile</span>
                </NavLink>
                <NavLink to="/addresses" className="nav-link">
                  <MapPin size={16} />
                  <span>Addresses</span>
                </NavLink>
                <NavLink to="/settings/tokens" className="nav-link">
                  <KeyRound size={16} />
                  <span>MCP Tokens</span>
                </NavLink>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={openDrawer}
                  aria-label="Open cart drawer"
                  data-testid="cart-nav-button"
                >
                  <ShoppingBag size={15} />
                  <span>Cart ({itemCount})</span>
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleLogout()}>
                  <LogOut size={15} />
                  <span>Logout</span>
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login" className="nav-link">
                  Login
                </NavLink>
                <Link to="/register" className="btn btn-primary btn-sm">
                  Create Account
                </Link>
              </>
            )}

            <span
              className={`health-dot ${healthStatus}`}
              title={`API status: ${healthStatus}`}
              data-testid="api-health-indicator"
            >
              {healthStatus === "ok" ? "API Online" : "API Issue"}
            </span>
          </nav>
        </div>
      </header>

      <main className={isGenieRoute ? "genie-main-container" : "container"}>{children}</main>
      <OrderNotifications />
      <CartDrawer />
      <RestaurantConflictDialog />
    </div>
  );
}
