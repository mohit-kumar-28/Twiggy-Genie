import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ChevronDown,
  Compass,
  Heart,
  Home,
  KeyRound,
  LogOut,
  MapPin,
  Menu,
  Receipt,
  Search,
  ShoppingBag,
  Sparkles,
  User,
  Users
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { api } from "../lib/api";
import { TwiggyBrand } from "./brand/TwiggyLogo";
import { CartDrawer } from "./CartDrawer";
import { OrderNotifications } from "./OrderNotifications";
import { RestaurantConflictDialog } from "./RestaurantConflictDialog";
import { Avatar, Drawer, Dropdown, ThemeToggle } from "./ui";

export function Layout({ children }: { children: ReactNode }) {
  const { auth, logout } = useAuth();
  const { itemCount, openDrawer } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const isGenieRoute = location.pathname.startsWith("/genie");
  const isLandingRoute = location.pathname === "/";
  const [healthStatus, setHealthStatus] = useState<"ok" | "degraded" | "error">("ok");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [guestMenuOpen, setGuestMenuOpen] = useState(false);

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
    setMobileMenuOpen(false);
    await logout();
    navigate("/login");
  };

  return (
    <div className={isGenieRoute ? "app-shell-genie" : "app-shell-root"}>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="app-header">
        <div className="header-inner">
          <div className="header-left">
            <Link to={auth ? "/discover" : "/"} className="brand-link" aria-label="Twiggy Genie Home">
              <TwiggyBrand variant="full" size="sm" />
            </Link>

            {auth && (
              <Link
                to="/addresses"
                className="header-city-pill"
                title="Manage delivery city and addresses"
                data-testid="header-city-pill"
              >
                <MapPin size={14} aria-hidden="true" />
                <span>{auth.profile.city}</span>
              </Link>
            )}
          </div>

          {auth ? (
            <>
              <nav className="nav-center" aria-label="Main navigation">
                <NavLink to="/discover" className="nav-link">
                  <Compass size={16} aria-hidden="true" />
                  <span>Discover</span>
                </NavLink>
                <NavLink to="/genie" className="nav-link nav-link-genie" data-testid="nav-ask-genie">
                  <Sparkles size={15} aria-hidden="true" />
                  <span>Ask Genie</span>
                </NavLink>
                <NavLink to="/search" className="nav-link">
                  <Search size={16} aria-hidden="true" />
                  <span>Search</span>
                </NavLink>
                <NavLink to="/groups" className="nav-link nav-desktop-xl-only">
                  <Users size={16} aria-hidden="true" />
                  <span>Groups</span>
                </NavLink>
              </nav>

              <div className="header-right">
                {healthStatus !== "ok" && (
                  <span
                    className="header-offline-pill"
                    role="status"
                    title="API connection degraded"
                    data-testid="api-health-indicator"
                  >
                    <AlertTriangle size={13} aria-hidden="true" />
                    <span>Connection issue</span>
                  </span>
                )}

                <NavLink to="/orders" className="nav-link nav-desktop-only">
                  <Receipt size={16} aria-hidden="true" />
                  <span>Orders</span>
                </NavLink>

                <button
                  type="button"
                  className="btn btn-secondary btn-sm header-cart-btn"
                  onClick={openDrawer}
                  aria-label="Open cart drawer"
                  data-testid="cart-nav-button"
                >
                  <ShoppingBag size={15} aria-hidden="true" />
                  <span>Cart ({itemCount})</span>
                </button>

                <ThemeToggle compact />

                <Dropdown
                  trigger={({ open, toggle }) => (
                    <button
                      type="button"
                      className="header-profile-trigger"
                      onClick={toggle}
                      aria-haspopup="menu"
                      aria-expanded={open}
                      aria-label="Account menu"
                      data-testid="account-menu-trigger"
                    >
                      <Avatar name={auth.user.name} size="sm" />
                      <span className="header-profile-name">{auth.user.name.split(" ")[0]}</span>
                      <ChevronDown size={14} aria-hidden="true" />
                    </button>
                  )}
                >
                  {(close) => (
                    <div className="account-dropdown-list">
                      <div className="account-dropdown-header">
                        <strong>{auth.user.name}</strong>
                        <span className="muted">{auth.profile.city} · {auth.profile.diet}</span>
                      </div>
                      <Link to="/profile" role="menuitem" className="account-menu-item" onClick={close}>
                        <User size={15} aria-hidden="true" />
                        <span>My Profile</span>
                      </Link>
                      <Link to="/addresses" role="menuitem" className="account-menu-item" onClick={close}>
                        <MapPin size={15} aria-hidden="true" />
                        <span>Addresses</span>
                      </Link>
                      <Link to="/preferences" role="menuitem" className="account-menu-item" onClick={close}>
                        <Heart size={15} aria-hidden="true" />
                        <span>Preferences &amp; Favorites</span>
                      </Link>
                      <Link to="/groups" role="menuitem" className="account-menu-item" onClick={close}>
                        <Users size={15} aria-hidden="true" />
                        <span>Group Orders</span>
                      </Link>
                      <Link to="/orders" role="menuitem" className="account-menu-item" onClick={close}>
                        <Receipt size={15} aria-hidden="true" />
                        <span>Orders</span>
                      </Link>
                      <Link to="/settings/tokens" role="menuitem" className="account-menu-item" onClick={close}>
                        <KeyRound size={15} aria-hidden="true" />
                        <span>MCP Tokens</span>
                      </Link>
                      <div className="account-menu-divider" />
                      <div className="account-menu-theme">
                        <span className="muted" style={{ fontSize: "0.78rem", fontWeight: 600 }}>Theme</span>
                        <ThemeToggle />
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        className="account-menu-item account-menu-danger"
                        onClick={() => void handleLogout()}
                      >
                        <LogOut size={15} aria-hidden="true" />
                        <span>Logout</span>
                      </button>
                    </div>
                  )}
                </Dropdown>

                <button
                  type="button"
                  className="ui-icon-btn ui-icon-btn-secondary mobile-menu-trigger"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Open menu"
                >
                  <Menu size={18} />
                </button>
              </div>
            </>
          ) : (
            <nav className="nav-right-guest" aria-label="Guest navigation">
              {isLandingRoute && (
                <div className="guest-anchor-links">
                  <a href="#how-it-works" className="nav-link">How it works</a>
                  <a href="#categories" className="nav-link">Categories</a>
                  <a href="#cities" className="nav-link">Cities</a>
                </div>
              )}
              {healthStatus !== "ok" && (
                <span className="header-offline-pill" role="status" data-testid="api-health-indicator">
                  <AlertTriangle size={13} aria-hidden="true" />
                  <span>Offline</span>
                </span>
              )}
              <span className="guest-theme-desktop">
                <ThemeToggle compact />
              </span>
              <NavLink to="/login" className="nav-link guest-login-link">
                Login
              </NavLink>
              <Link to="/register" className="btn btn-primary btn-sm guest-cta-header">
                Get started
              </Link>
              <button
                type="button"
                className="ui-icon-btn ui-icon-btn-secondary guest-mobile-menu-btn"
                onClick={() => setGuestMenuOpen(true)}
                aria-label="Open menu"
              >
                <Menu size={18} />
              </button>
            </nav>
          )}
        </div>
      </header>

      <main
        id="main-content"
        className={isGenieRoute ? "genie-main-container" : isLandingRoute ? "landing-main" : "container with-mobile-nav-pad"}
      >
        {children}
      </main>

      {auth && !isGenieRoute && (
        <nav className="mobile-bottom-nav" aria-label="Mobile quick navigation">
          <NavLink to="/discover" className="mobile-bottom-item">
            <Home size={18} aria-hidden="true" />
            <span>Home</span>
          </NavLink>
          <NavLink to="/search" className="mobile-bottom-item">
            <Search size={18} aria-hidden="true" />
            <span>Search</span>
          </NavLink>
          <NavLink to="/genie" className="mobile-bottom-item mobile-bottom-genie">
            <span className="mobile-genie-orb">
              <Sparkles size={18} aria-hidden="true" />
            </span>
            <span>Genie</span>
          </NavLink>
          <NavLink to="/orders" className="mobile-bottom-item">
            <Receipt size={18} aria-hidden="true" />
            <span>Orders</span>
          </NavLink>
          <button type="button" className="mobile-bottom-item" onClick={openDrawer}>
            <span className="mobile-cart-wrap">
              <ShoppingBag size={18} aria-hidden="true" />
              {itemCount > 0 && <span className="mobile-cart-badge">{itemCount}</span>}
            </span>
            <span>Cart</span>
          </button>
        </nav>
      )}

      {auth && (
        <Drawer
          open={mobileMenuOpen}
          onClose={() => setMobileMenuOpen(false)}
          title="Account & Settings"
          side="right"
        >
          <div style={{ display: "grid", gap: "0.5rem" }}>
            <div className="account-dropdown-header" style={{ padding: "0.5rem 0.25rem 0.75rem" }}>
              <strong>{auth.user.name}</strong>
              <span className="muted">{auth.user.email} · {auth.profile.city}</span>
            </div>
            <Link to="/profile" className="account-menu-item" onClick={() => setMobileMenuOpen(false)}>
              <User size={16} /> <span>My Profile</span>
            </Link>
            <Link to="/addresses" className="account-menu-item" onClick={() => setMobileMenuOpen(false)}>
              <MapPin size={16} /> <span>Addresses</span>
            </Link>
            <Link to="/preferences" className="account-menu-item" onClick={() => setMobileMenuOpen(false)}>
              <Heart size={16} /> <span>Preferences &amp; Favorites</span>
            </Link>
            <Link to="/groups" className="account-menu-item" onClick={() => setMobileMenuOpen(false)}>
              <Users size={16} /> <span>Group Orders</span>
            </Link>
            <Link to="/orders" className="account-menu-item" onClick={() => setMobileMenuOpen(false)}>
              <Receipt size={16} /> <span>Order History</span>
            </Link>
            <Link to="/settings/tokens" className="account-menu-item" onClick={() => setMobileMenuOpen(false)}>
              <KeyRound size={16} /> <span>MCP Tokens</span>
            </Link>
            <div className="account-menu-divider" />
            <div style={{ display: "grid", gap: "0.4rem", padding: "0.35rem 0" }}>
              <span className="muted" style={{ fontSize: "0.82rem", fontWeight: 600 }}>Theme</span>
              <ThemeToggle />
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ marginTop: "0.5rem", justifyContent: "flex-start" }}
              onClick={() => void handleLogout()}
            >
              <LogOut size={16} />
              <span>Logout</span>
            </button>
          </div>
        </Drawer>
      )}

      {!auth && (
        <Drawer
          open={guestMenuOpen}
          onClose={() => setGuestMenuOpen(false)}
          title="Twiggy Genie"
          side="right"
        >
          <div style={{ display: "grid", gap: "0.65rem" }}>
            <a href="#how-it-works" className="account-menu-item" onClick={() => setGuestMenuOpen(false)}>
              <span>How it works</span>
            </a>
            <a href="#categories" className="account-menu-item" onClick={() => setGuestMenuOpen(false)}>
              <span>Explore your favorite food</span>
            </a>
            <a href="#cities" className="account-menu-item" onClick={() => setGuestMenuOpen(false)}>
              <span>Supported cities</span>
            </a>
            <div className="account-menu-divider" />
            <div style={{ display: "grid", gap: "0.4rem", padding: "0.35rem 0" }}>
              <span className="muted" style={{ fontSize: "0.82rem", fontWeight: 600 }}>Theme</span>
              <ThemeToggle />
            </div>
            <div className="account-menu-divider" />
            <Link to="/login" className="btn btn-secondary" onClick={() => setGuestMenuOpen(false)}>
              Login
            </Link>
            <Link to="/register" className="btn btn-primary" onClick={() => setGuestMenuOpen(false)}>
              Get started
            </Link>
          </div>
        </Drawer>
      )}

      <OrderNotifications />
      <CartDrawer />
      <RestaurantConflictDialog />
    </div>
  );
}
