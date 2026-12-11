import { useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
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
              className="btn btn-secondary mobile-menu-btn"
              aria-expanded={drawerOpen}
              aria-controls="primary-navigation"
              onClick={() => setDrawerOpen((prev) => !prev)}
            >
              Menu
            </button>
            <span className="header-section-label">{activeNav.label}</span>
          </div>

          <div className="header-right">
            <span
              className="currency-pill"
              title="Active base currency"
              aria-label={`Base currency ${user?.currency_code ?? "PHP"}`}
            >
              {user?.currency_code ?? "PHP"}
            </span>
          </div>
        </header>

        <main id="main-content" className="app-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
