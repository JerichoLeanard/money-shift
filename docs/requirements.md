# Money Shift — Requirements Specification (Phase 1)

## Problem & Solution
Standard budget apps only log past expenses and fail to separate non-negotiable fixed obligations from discretionary/luxury spending. Money Shift tracks accounts, recurring obligations, Essential vs. Luxury spending caps, and projects 3/6/12-month cashflow runways—including non-destructive "What-If" luxury purchase simulations.

## Functional Requirements (MVP v1)
- **FR-01 (Auth & Isolation):** User registration, login, and strict per-user data ownership.
- **FR-02 (Account Management):** Financial accounts (`CHECKING`, `SAVINGS`, `CASH`, `CREDIT`) with liquid balance flags.
- **FR-03 (Transaction Ledger):** Income, expense, and atomic two-leg internal transfers.
- **FR-04 (Recurring Rules):** Scheduled income and fixed bills with month-end clamping (`min(anchor_day, days_in_month)`).
- **FR-05 (CSV Ingestion):** Atomic batch CSV import with duplicate protection (`sha256(account_id | date | amount_minor | normalized_merchant | daily_seq)`).
- **FR-06 (Monthly Reporting):** Category rollups, budget cap tracking, and Essential vs. Luxury spending ratios.
- **FR-07 (Cashflow Forecasting Engine):** Deterministic 3/6/12-month runway projection with graceful zero-history fallback.
- **FR-08 (Scenario Simulation):** Non-destructive "What-If" luxury purchase and category adjustment simulations.
- **FR-09 (Visual Monitoring):** Track views for accounts, budgets, recurring obligations, and forecast vs. What-If charts.
- **FR-10 (Core Automations):** Keyword auto-categorization, idempotent recurring materialization, and automated threshold checks.
- **FR-11 (Alert Center):** In-app PostgreSQL alerts in v1 (W3C Web Push VAPID deferred to v1.1).
- **FR-12 (Analytics & Advice):** Deterministic analytics in v1 (optional cached LLM narrative adapter deferred to v1.1).
- **FR-13 (Installable Mobile Web App):** W3C Web App Manifest + Service Worker for mobile home-screen installation without offline write-sync conflicts.

## Non-Functional Requirements
- **NFR-01 (Monetary Precision):** All amounts stored as integer minor units (`BIGINT` centavos for `PHP`).
- **NFR-02 (Atomicity):** Multi-step financial writes execute inside PostgreSQL ACID transactions.
- **NFR-03 (Security):** Argon2id/bcrypt password hashing and ownership enforcement on every protected query.
- **NFR-04 (Portability):** Single-command startup via Docker Compose across Windows 11 (WSL 2), macOS, and Linux.
- **NFR-05 (Performance):** Paginated and indexed transaction queries.
- **NFR-06 (Determinism):** Pure, side-effect-free domain calculation engines.
