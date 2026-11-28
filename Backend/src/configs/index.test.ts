import { expect } from "chai";
import { minutesToTimespan, resolveJwtSecret } from "configs";
import { validateEnv } from "configs/validations.config";

describe("minutesToTimespan() converts a config value into a jsonwebtoken expiry string", () => {
  it("should append 'm' when the value is a bare number of minutes", () => {
    expect(minutesToTimespan("15", 30)).to.equal("15m");
  });

  it("should return the value unchanged when it already has a unit (e.g. 1h, 15m)", () => {
    expect(minutesToTimespan("1h", 15)).to.equal("1h");
    expect(minutesToTimespan("15m", 30)).to.equal("15m");
  });

  it("should use the default minutes when the value is undefined or blank", () => {
    expect(minutesToTimespan(undefined, 15)).to.equal("15m");
    expect(minutesToTimespan("  ", 15)).to.equal("15m");
  });
});

describe("validateEnv() validates process.env at boot", () => {
  const productionEnv = {
    NODE_ENV: "PRODUCTION",
    DATABASE_URL: "postgres://db",
    JWT_ACCESS_TOKEN_SECRET: "secret",
    MAILGUN_API_KEY: "key",
    MAILGUN_DOMAIN: "mg.example.com",
    MAILGUN_APP_FROM_EMAIL: "app@example.com",
    MAILGUN_BASE_URL: "https://api.mailgun.net",
    PAYSTACK_SECRET_KEY: "sk_live",
  };

  it("should accept a complete production environment and apply defaults", () => {
    const env = validateEnv(productionEnv);
    expect(env.PORT).to.equal(3000);
    expect(env.SYNCHRONIZE_ORM).to.equal(false);
  });

  it("should throw naming every missing variable when production secrets are absent", () => {
    const { JWT_ACCESS_TOKEN_SECRET, PAYSTACK_SECRET_KEY, ...rest } = productionEnv;
    expect(() => validateEnv(rest)).to.throw(
      /JWT_ACCESS_TOKEN_SECRET.*is required.*PAYSTACK_SECRET_KEY.*is required/,
    );
  });

  it("should throw when NODE_ENV is missing", () => {
    expect(() => validateEnv({})).to.throw(/NODE_ENV.*is required/);
  });

  it("should allow provider secrets to be absent in DEVELOPMENT", () => {
    expect(() =>
      validateEnv({ NODE_ENV: "DEVELOPMENT", DATABASE_URL: "postgres://db" }),
    ).to.not.throw();
  });

  it("should parse SYNCHRONIZE_ORM=false as false rather than a truthy string", () => {
    const env = validateEnv({
      NODE_ENV: "DEVELOPMENT",
      DATABASE_URL: "postgres://db",
      SYNCHRONIZE_ORM: "false",
    });
    expect(env.SYNCHRONIZE_ORM).to.equal(false);
  });
});

describe("resolveJwtSecret() picks the HS256 signing secret", () => {
  it("should return JWT_ACCESS_TOKEN_SECRET when set", () => {
    expect(
      resolveJwtSecret({ NODE_ENV: "PRODUCTION", JWT_ACCESS_TOKEN_SECRET: "s" }),
    ).to.equal("s");
  });

  it("should fall back to the dev secret only in DEVELOPMENT", () => {
    expect(resolveJwtSecret({ NODE_ENV: "DEVELOPMENT" })).to.equal(
      "hjsccessTokenSecret",
    );
  });

  it("should throw outside DEVELOPMENT when the secret is missing", () => {
    expect(() => resolveJwtSecret({ NODE_ENV: "STAGING" })).to.throw(
      /JWT_ACCESS_TOKEN_SECRET/,
    );
  });
});
