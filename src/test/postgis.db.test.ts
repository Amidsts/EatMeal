import { expect } from "chai";
import { AppDataSource } from "models/datasource";

describe("test database", () => {
  it("should have PostGIS enabled", async () => {
    const [row] = await AppDataSource.query(`SELECT PostGIS_Version() AS version`);

    expect(row.version).to.be.a("string").and.not.be.empty;
  });

  it("should measure geography distance with ST_DWithin", async () => {
    // Lekki Phase 1 -> Victoria Island, about 4.3 km apart.
    const [row] = await AppDataSource.query(
      `SELECT
         ST_DWithin(a, b, 5000) AS within_5km,
         ST_DWithin(a, b, 3000) AS within_3km
       FROM (SELECT
         ST_SetSRID(ST_MakePoint(3.4746, 6.4474), 4326)::geography AS a,
         ST_SetSRID(ST_MakePoint(3.4366, 6.4281), 4326)::geography AS b) points`,
    );

    expect(row.within_5km).to.equal(true);
    expect(row.within_3km).to.equal(false);
  });

  it("should have run the raw-SQL migrations", async () => {
    const rows = await AppDataSource.query(`SELECT name FROM migrations`);

    expect(rows.map((r: { name: string }) => r.name)).to.include(
      "EnablePostgis1794477888573",
    );
  });
});
