import { expect } from "chai";
import { ConfigKeys } from "controllers/config/configKeys";
import { ConfigEntryEntity } from "models/configEntry/config_entry.entity";
import { catalogConfig, seedCatalogConfig } from "./seedCatalogConfig";

describe("seedCatalogConfig()", () => {
  it("should insert every catalog and pricing key with its default", async () => {
    await seedCatalogConfig();

    const rows = await ConfigEntryEntity.find();
    expect(rows.map((row) => row.key)).to.have.members(
      Object.keys(catalogConfig),
    );
    const cities = rows.find(
      (row) => row.key === ConfigKeys.SERVICE_AREA_CITIES,
    );
    expect(cities?.value).to.deep.equal(["Lagos"]);
  });

  it("should not overwrite a value an admin changed when re-run", async () => {
    await seedCatalogConfig();
    await ConfigEntryEntity.update(
      { key: ConfigKeys.PRICING_MEAL_COMMISSION_BPS },
      { value: 1500 },
    );

    await seedCatalogConfig();

    const row = await ConfigEntryEntity.findOneByOrFail({
      key: ConfigKeys.PRICING_MEAL_COMMISSION_BPS,
    });
    expect(row.value).to.equal(1500);
  });

  it("should add only missing keys after a partial earlier seed", async () => {
    await seedCatalogConfig();
    await ConfigEntryEntity.delete({ key: ConfigKeys.CATALOG_MAX_DAYS_AHEAD });

    await seedCatalogConfig();

    expect(await ConfigEntryEntity.count()).to.equal(
      Object.keys(catalogConfig).length,
    );
  });

  it("should leave one row per key when two seeds run at once", async () => {
    await Promise.all([seedCatalogConfig(), seedCatalogConfig()]);

    expect(await ConfigEntryEntity.count()).to.equal(
      Object.keys(catalogConfig).length,
    );
  });
});
