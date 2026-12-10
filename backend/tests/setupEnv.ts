const baseUrl =
  process.env.DATABASE_URL ??
  "postgresql://moneyshift:moneyshift_dev_password@db:5432/moneyshift_db";

const parsed = new URL(baseUrl);
parsed.pathname = "/moneyshift_test";

process.env.DATABASE_URL = parsed.toString();
process.env.NODE_ENV = "test";
