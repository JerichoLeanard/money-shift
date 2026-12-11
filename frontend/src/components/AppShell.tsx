import { useEffect, useMemo, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { OfflineBanner } from "./OfflineBanner";

interface NavItem {
  to: string;
  label: string;
  end?: boolean;
}

const BASE_NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Overview", end: true },
  { to: "/accounts", label: "Accounts" },
  { to: "/transactions", label: "Transactions" },
  { to: "/recurring", label: "Recurring" },
  { to: "/budgets", label: "Budgets" },
  { to: "/analytics", label: "Analytics" },
  { to: "/forecast", label: "Forecast" },
  { to: "/alerts", label: "Alerts" },
  { to: "/settings", label: "Settings" },
];

export function AppShell() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const navItems = useMemo(() => {
    if (user?.role === "ADMIN") {
      return [...BASE_NAV_ITEMS, { to: "/admin", label: "Admin" }];
    }
    return BASE_NAV_ITEMS;
  }, [user?.role]);

  const activeNav =
    navItems.find((item) =>
      item.end
        ? location.pathname === item.to
        : location.pathname.startsWith(item.to),
    ) ?? navItems[0];

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [drawerOpen]);

  function handleFabClick() {
    const fabEvent = new CustomEvent("money-shift:fab", { cancelable: true });
    const handled = !window.dispatchEvent(fabEvent);
    if (!handled) {
      navigate("/transactions");
    }
  }

  return (
    <div className="app-layout">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {drawerOpen && (
        <div
          className="drawer-backdrop"
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
        />
      )}

      <aside
        id="primary-navigation"
        className={drawerOpen ? "app-sidebar is-open" : "app-sidebar"}
        aria-label="Primary navigation"
      >
        <div>
          <div className="sidebar-brand">
            <NavLink to="/" className="brand-lockup">
              <span className="brand-mark" aria-hidden="true">
                MS
              </span>
              <span className="brand-name">Money Shift</span>
            </NavLink>

            <button
              type="button"
              className="btn btn-secondary drawer-close-btn"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation menu"
            >
              Close
            </button>
          </div>

          <nav className="sidebar-nav">
            <ul className="nav-list">
              {navItems.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      isActive ? "nav-link active" : "nav-link"
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="sidebar-footer">
          <div>
            <div className="sidebar-user-email">{user?.email}</div>
            <div className="sidebar-user-meta">
              Ledger currency: {user?.currency_code ?? "PHP"}
            </div>
          </div>
          <button type="button" className="btn btn-secondary" onClick={logout}>
            Sign out
          </button>
        </div>
      </aside>

      <div className="app-main-column">
        <OfflineBanner />

        <header className="app-header">
          <div className="header-left">
            <button
              type="button"
              className="icon-circle-btn mobile-menu-btn"
              aria-expanded={drawerOpen}
              aria-controls="primary-navigation"
              aria-label="Open navigation menu"
              onClick={() => setDrawerOpen((prev) => !prev)}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <line x1="4" y1="7" x2="20" y2="7" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="17" x2="20" y2="17" />
              </svg>
            </button>
            <span className="header-section-label">{activeNav.label}</span>
          </div>

          <div className="header-right">
            <Link
              to="/alerts"
              className="icon-circle-btn"
              aria-label="Open Alerts"
              title="Alerts"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
            </Link>

            <Link
              to="/settings"
              className="currency-pill"
              style={{ textDecoration: "none" }}
              title="Currency & account settings"
              aria-label={`Base currency ${user?.currency_code ?? "PHP"}, open Settings`}
            >
              {user?.currency_code ?? "PHP"}
            </Link>
          </div>
        </header>

        <main id="main-content" className="app-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>

      {/* Mobile & Tablet Floating Glassmorphic Bottom Nav + Detached Circular FAB */}
      <div className="floating-dock-wrap" aria-label="Quick navigation dock">
        <nav className="floating-nav" aria-label="Bottom navigation">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              isActive ? "floating-nav-item active" : "floating-nav-item"
            }
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 10.5L12 3l9 7.5" />
              <path d="M5 9.5V20h14V9.5" />
            </svg>
            <span>Home</span>
          </NavLink>

          <NavLink
            to="/accounts"
            className={({ isActive }) =>
              isActive ? "floating-nav-item active" : "floating-nav-item"
            }
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="2" y="5" width="20" height="14" rx="3" />
              <line x1="2" y1="10" x2="22" y2="10" />
            </svg>
            <span>Wallet</span>
          </NavLink>

          <NavLink
            to="/budgets"
            className={({ isActive }) =>
              isActive ? "floating-nav-item active" : "floating-nav-item"
            }
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 2v20" />
              <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            </svg>
            <span>Plan</span>
          </NavLink>

          <NavLink
            to="/transactions"
            className={({ isActive }) =>
              isActive ? "floating-nav-item active" : "floating-nav-item"
            }
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <polyline points="12 7 12 12 15 14" />
            </svg>
            <span>History</span>
          </NavLink>
        </nav>

        <button
          type="button"
          className="floating-fab"
          aria-label="Quick add entry"
          onClick={handleFabClick}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>
      </div>
    </div>
  );
}
