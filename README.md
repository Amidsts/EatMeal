## Project

EatMeal is a food pre-ordering platform connecting customers with home cooks, covering meal browsing, cart/checkout, wallet-based payments and order fulfillment.

## Database tests

`*.db.test.ts` files run against a real Postgres + PostGIS, not stubs.

```bash
pnpm test:db:up   # starts postgis/postgis on localhost:5433 (docker-compose.yml, data in tmpfs)
pnpm test:db      # mocha --config .mocharc.db.json
```

The suite rebuilds the schema (`synchronize(true)` + migrations) and truncates every table after each test, so it refuses to run unless the database name ends with `_test`. Override the target with `TEST_DATABASE_URL`. `pnpm test` skips these files.

PostGIS is required in every environment (listings store `geography(Point,4326)`); production Postgres must allow `CREATE EXTENSION postgis` (migration `EnablePostgis`).
