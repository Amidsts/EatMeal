import { expect } from "chai";
import sinon from "sinon";
import { InternalError, RouteError } from "configs/errors";
import { redisClient } from "configs/redis";
import { redisKeys } from "configs/redis/keys";
import { ConfigEntryEntity } from "models/configEntry/config_entry.entity";
import { ConfigValueType } from "models/configEntry/config_entry.types";
import { errors } from "utils/errors";
import { ConfigKeys } from "./configKeys";
import {
  ensureConfigValue,
  clearLocalConfigCache,
  getArrayConfig,
  getBooleanConfig,
  getNumberConfig,
  getStringConfig,
  updateConfigEntry,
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

describe("config controller reads and updates runtime config", () => {
  let redisGet: sinon.SinonStub;
  let redisSet: sinon.SinonStub;
  let redisDel: sinon.SinonStub;
  let findEntry: sinon.SinonStub;

  beforeEach(() => {
    clearLocalConfigCache();
    redisGet = sinon.stub(redisClient, "get").resolves(null);
    redisSet = sinon.stub(redisClient, "set").resolves("OK" as any);
    redisDel = sinon.stub(redisClient, "del").resolves(1);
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

  describe("ensureConfigValue() checks type and bounds", () => {
    const cases: [ConfigValueType, unknown, boolean][] = [
      [ConfigValueType.NUMBER, 10, true],
      [ConfigValueType.NUMBER, 10.5, true],
      [ConfigValueType.NUMBER, Infinity, false],
      [ConfigValueType.NUMBER, "10", false],
      [ConfigValueType.BOOLEAN, false, true],
      [ConfigValueType.BOOLEAN, "false", false],
      [ConfigValueType.STRING, "paystack", true],
      [ConfigValueType.JSON, { a: 1 }, true],
      [ConfigValueType.JSON, [1, 2], false],
      [ConfigValueType.JSON, null, false],
      [ConfigValueType.ARRAY, [3000, 6000], true],
      [ConfigValueType.ARRAY, { a: 1 }, false],
    ];
    for (const [valueType, value, ok] of cases) {
      it(`should ${ok ? "accept" : "reject"} ${JSON.stringify(value)} for ${valueType}`, () => {
        const entry = makeEntry({ valueType, minValue: null, maxValue: null });
        const run = () => ensureConfigValue(entry, value);
        if (ok) expect(run).to.not.throw();
        else
          expect(run).to.throw(
            RouteError,
            errors.CONFIG_VALUE_INVALID(entry.key, valueType).message,
          );
      });
    }

    it("should reject a number outside min/max with 422", () => {
      try {
        ensureConfigValue(makeEntry(), 601);
        expect.fail("should have thrown");
      } catch (err: any) {
        expect(err).to.be.instanceOf(RouteError);
        expect(err.statusCode).to.equal(422);
        expect(err.message).to.equal(
          errors.CONFIG_VALUE_OUT_OF_BOUNDS("OFFER_TTL_SECONDS").message,
        );
      }
    });
  });

  describe("updateConfigEntry() saves a checked value and invalidates caches", () => {
    let update: sinon.SinonStub;

    beforeEach(() => {
      redisGet
        .withArgs(redisKeys.configKey(ConfigKeys.CONFIG_WHITELISTED_ADMINS))
        .resolves(JSON.stringify(["admin-1"]));
      findEntry.withArgs({ key: "OFFER_TTL_SECONDS" }).resolves(makeEntry());
      update = sinon
        .stub(ConfigEntryEntity, "update")
        .resolves({ affected: 1 } as any);
    });

    it("should reject an admin who is not whitelisted with 403", async () => {
      await expect(
        updateConfigEntry({
          key: "OFFER_TTL_SECONDS",
          value: 30,
          adminId: "admin-2",
        }),
      ).to.be.rejectedWith(RouteError, errors.CONFIG_NOT_ALLOWED.message);
      expect(update.called).to.equal(false);
    });

    it("should save the value and admin, then drop the Redis copy", async () => {
      const updated = await updateConfigEntry({
        key: "OFFER_TTL_SECONDS",
        value: 30,
        adminId: "admin-1",
      });

      expect(updated.value).to.equal(30);
      expect(updated.updatedBy).to.equal("admin-1");
      expect(update.firstCall.args).to.deep.equal([
        { key: "OFFER_TTL_SECONDS" },
        { value: 30, updatedBy: "admin-1" },
      ]);
      expect(
        redisDel.calledWith(redisKeys.configKey("OFFER_TTL_SECONDS")),
      ).to.equal(true);
    });

    it("should reject an unknown key with 404 and write nothing", async () => {
      await expect(
        updateConfigEntry({ key: "NOPE", value: 1, adminId: "admin-1" }),
      ).to.be.rejectedWith(RouteError, errors.CONFIG_KEY_UNKNOWN("NOPE").message);
      expect(update.called).to.equal(false);
      expect(redisDel.called).to.equal(false);
    });

    describe("whitelist keys", () => {
      const ADMIN_ID = "0b1e6f3a-2c4d-4e5f-8a9b-1c2d3e4f5a6b";
      const OTHER_ID = "7c8d9e0f-1a2b-4c3d-9e4f-5a6b7c8d9e0f";

      beforeEach(() => {
        redisGet
          .withArgs(redisKeys.configKey(ConfigKeys.CONFIG_WHITELISTED_ADMINS))
          .resolves(JSON.stringify([ADMIN_ID]));
        for (const key of [
          ConfigKeys.CONFIG_WHITELISTED_ADMINS,
          ConfigKeys.ADMIN_INVITE_WHITELISTED_ADMINS,
        ]) {
          findEntry.withArgs({ key }).resolves(
            makeEntry({
              key,
              value: [ADMIN_ID],
              valueType: ConfigValueType.ARRAY,
              minValue: null,
              maxValue: null,
            }),
          );
        }
      });

      const badValues: [string, unknown[]][] = [
        ["an empty list", []],
        ["a number", [123]],
        ["a non-UUID string", ["alice@x.com"]],
        ["a padded UUID", [` ${ADMIN_ID}`]],
      ];
      for (const key of [
        ConfigKeys.CONFIG_WHITELISTED_ADMINS,
        ConfigKeys.ADMIN_INVITE_WHITELISTED_ADMINS,
      ]) {
        for (const [label, value] of badValues) {
          it(`should reject ${label} for ${key} with 400 and write nothing`, async () => {
            try {
              await updateConfigEntry({ key, value, adminId: ADMIN_ID });
              expect.fail("should have thrown");
            } catch (err: any) {
              expect(err).to.be.instanceOf(RouteError);
              expect(err.statusCode).to.equal(400);
              expect(err.message).to.equal(
                errors.CONFIG_WHITELIST_INVALID(key).message,
              );
            }
            expect(update.called).to.equal(false);
          });
        }
      }

      it("should reject removing yourself from the config whitelist with 422", async () => {
        try {
          await updateConfigEntry({
            key: ConfigKeys.CONFIG_WHITELISTED_ADMINS,
            value: [OTHER_ID],
            adminId: ADMIN_ID,
          });
          expect.fail("should have thrown");
        } catch (err: any) {
          expect(err).to.be.instanceOf(RouteError);
          expect(err.statusCode).to.equal(422);
          expect(err.message).to.equal(errors.CONFIG_CANNOT_REMOVE_SELF.message);
        }
        expect(update.called).to.equal(false);
      });

      it("should save a config whitelist that still includes the caller", async () => {
        await updateConfigEntry({
          key: ConfigKeys.CONFIG_WHITELISTED_ADMINS,
          value: [ADMIN_ID, OTHER_ID],
          adminId: ADMIN_ID,
        });
        expect(update.calledOnce).to.equal(true);
      });

      it("should let a config admin set an admin-invite whitelist without themselves", async () => {
        await updateConfigEntry({
          key: ConfigKeys.ADMIN_INVITE_WHITELISTED_ADMINS,
          value: [OTHER_ID],
          adminId: ADMIN_ID,
        });
        expect(update.calledOnce).to.equal(true);
      });
    });

    it("should reject an out-of-bounds value and write nothing", async () => {
      await expect(
        updateConfigEntry({
          key: "OFFER_TTL_SECONDS",
          value: 1,
          adminId: "admin-1",
        }),
      ).to.be.rejectedWith(
        RouteError,
        errors.CONFIG_VALUE_OUT_OF_BOUNDS("OFFER_TTL_SECONDS").message,
      );
      expect(update.called).to.equal(false);
    });
  });
});
