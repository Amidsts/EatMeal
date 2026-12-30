import { expect } from "chai";
import sinon from "sinon";
import { InternalError } from "configs/errors";
import { redisClient } from "configs/redis";
import { redisKeys } from "configs/redis/keys";
import { ConfigEntryEntity } from "models/configEntry/config_entry.entity";
import { ConfigValueType } from "models/configEntry/config_entry.types";
import { errors } from "utils/errors";
import {
  clearLocalConfigCache,
  getArrayConfig,
  getBooleanConfig,
  getNumberConfig,
  getStringConfig,
} from "./index";

function makeEntry(
  overrides: Partial<ConfigEntryEntity> = {},
): ConfigEntryEntity {
  return Object.assign(new ConfigEntryEntity(), {
    key: "OFFER_TTL_SECONDS",
    value: 25,
    valueType: ConfigValueType.NUMBER,
    description: "offer ttl",
    minValue: 5,
    maxValue: 600,
    updatedBy: null,
    ...overrides,
  });
}

describe("config controller reads runtime config", () => {
  let redisGet: sinon.SinonStub;
  let redisSet: sinon.SinonStub;
  let findEntry: sinon.SinonStub;

  beforeEach(() => {
    clearLocalConfigCache();
    redisGet = sinon.stub(redisClient, "get").resolves(null);
    redisSet = sinon.stub(redisClient, "set").resolves("OK" as any);
    findEntry = sinon.stub(ConfigEntryEntity, "findOneBy").resolves(null);
  });

  describe("getNumberConfig() / getArrayConfig() read through the caches", () => {
    it("should return the default when the key is not seeded", async () => {
      expect(await getNumberConfig("UNKNOWN", 7)).to.equal(7);
    });

    it("should read the database on a cold cache, then fill Redis", async () => {
      findEntry.resolves(makeEntry({ value: 40 }));
      expect(await getNumberConfig("OFFER_TTL_SECONDS", 25)).to.equal(40);
      expect(
        redisSet.calledWith(redisKeys.configKey("OFFER_TTL_SECONDS"), "40"),
      ).to.equal(true);
    });

    it("should use the Redis value without touching the database", async () => {
      redisGet.resolves("[1,2]");
      expect(await getArrayConfig("DISPATCH_RADII_METERS", [])).to.deep.equal([
        1, 2,
      ]);
      expect(findEntry.called).to.equal(false);
    });

    it("should serve repeat reads from process memory", async () => {
      findEntry.resolves(makeEntry({ value: 40 }));
      await getNumberConfig("OFFER_TTL_SECONDS");
      await getNumberConfig("OFFER_TTL_SECONDS");
      expect(findEntry.calledOnce).to.equal(true);
      expect(redisGet.calledOnce).to.equal(true);
    });

    it("should clear the local cache on the next miss once it holds 50 entries", async () => {
      for (let i = 1; i <= 51; i++) {
        findEntry
          .withArgs({ key: `K${i}` })
          .resolves(makeEntry({ key: `K${i}`, value: i }));
      }
      for (let i = 1; i <= 50; i++) await getNumberConfig(`K${i}`);

      // K1 is still cached while the cache holds 50 entries
      findEntry.resetHistory();
      await getNumberConfig("K1");
      expect(findEntry.called).to.equal(false);

      // a miss (K51) clears the cache, so K1 is read again
      await getNumberConfig("K51");
      findEntry.resetHistory();
      expect(await getNumberConfig("K1")).to.equal(1);
      expect(findEntry.calledOnceWith({ key: "K1" })).to.equal(true);
    });

    it("should fall back to the database when Redis is down", async () => {
      redisGet.rejects(new Error("redis down"));
      findEntry.resolves(makeEntry({ value: 40 }));
      expect(await getNumberConfig("OFFER_TTL_SECONDS")).to.equal(40);
    });

    it("should throw an InternalError when a seeded value has the wrong type", async () => {
      findEntry.resolves(makeEntry({ value: "not a number" }));
      await expect(getNumberConfig("OFFER_TTL_SECONDS", 25)).to.be.rejectedWith(
        InternalError,
        errors.CONFIG_VALUE_WRONG_TYPE("OFFER_TTL_SECONDS", "number").message,
      );
    });

    it("should return a seeded value that is falsy but of the right type", async () => {
      findEntry.resolves(makeEntry({ value: 0 }));
      expect(await getNumberConfig("WALLET_MAX_BALANCE", 99)).to.equal(0);
    });

    for (const [name, read, value, expected] of [
      ["getStringConfig", () => getStringConfig("K", "d"), 42, "string"],
      [
        "getBooleanConfig",
        () => getBooleanConfig("K", true),
        "true",
        "boolean",
      ],
      ["getArrayConfig", () => getArrayConfig("K", []), { a: 1 }, "array"],
    ] as const) {
      it(`${name}() should throw when the seeded value is not a ${expected}`, async () => {
        redisGet.resolves(JSON.stringify(value));
        await expect(read()).to.be.rejectedWith(
          InternalError,
          errors.CONFIG_VALUE_WRONG_TYPE("K", expected).message,
        );
      });
    }

    it("getStringConfig() / getBooleanConfig() return the default only when the key is missing", async () => {
      expect(await getStringConfig("MISSING_KEY", "paystack")).to.equal(
        "paystack",
      );
      expect(await getBooleanConfig("MISSING_KEY", true)).to.equal(true);
    });
  });
});
