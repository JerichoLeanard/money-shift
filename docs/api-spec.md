# Money Shift — REST API Contract v1 (Phase 2)

Base URL: `/api/v1`

- `GET /health` — Service and PostgreSQL health check (`200` / `503`)
- `POST /auth/register`, `POST /auth/login`, `GET /auth/me`
- `GET /accounts`, `POST /accounts`, `PATCH /accounts/:id`
- `GET /categories`, `POST /categories`, `GET /categorization-rules`, `POST /categorization-rules`, `DELETE /categorization-rules/:id`
- `GET /transactions`, `POST /transactions`, `POST /transactions/transfer`, `DELETE /transactions/:id`
- `POST /accounts/:accountId/import-csv`
- `GET /recurring-rules`, `POST /recurring-rules`, `PATCH /recurring-rules/:id`, `POST /recurring-rules/materialize`
- `PUT /budgets`, `GET /analytics/monthly`
- `GET /forecast`, `POST /forecast/simulate`
- `GET /alerts`, `PATCH /alerts/:id/read`
