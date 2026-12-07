import { expect } from "chai";
import { resolveDevSecret, resolveJwtSecret } from "configs";
import { validateEnv } from "configs/validations.config";

describe("resolveDevSecret() picks a secret that only DEVELOPMENT may default", () => {
  it("should return the env value when set", () => {
    expect(
      resolveDevSecret({ NODE_ENV: "PRODUCTION", SOME_SECRET: "s" }, "SOME_SECRET", "dev"),
    ).to.equal("s");
  });

  it("should fall back to the dev value only in DEVELOPMENT", () => {
    expect(
      resolveDevSecret({ NODE_ENV: "DEVELOPMENT" }, "SOME_SECRET", "dev"),
    ).to.equal("dev");
  });

  it("should throw outside DEVELOPMENT when the secret is missing", () => {
    expect(() =>
      resolveDevSecret({ NODE_ENV: "STAGING" }, "SOME_SECRET", "dev"),
    ).to.throw(/SOME_SECRET/);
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
    S3_BUCKET: "eatmeal-kyc",
    S3_ACCESS_KEY_ID: "access",
    S3_SECRET_ACCESS_KEY: "secret",
    KYC_ENCRYPTION_KEY: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
    YOUVERIFY_API_KEY: "yv_live",
    YOUVERIFY_WEBHOOK_SECRET: "yv_whsec",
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
