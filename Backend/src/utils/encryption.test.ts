import { expect } from "chai";
import { decryptText, encryptText, maskNumber } from "./encryption";

describe("KYC field encryption (AES-256-GCM)", () => {
  it("should round-trip and use a fresh IV each time", () => {
    const a = encryptText("12345678901");
    const b = encryptText("12345678901");
    expect(a.equals(b)).to.equal(false);
    expect(decryptText(a)).to.equal("12345678901");
    expect(a.includes(Buffer.from("12345678901"))).to.equal(false);
  });

  it("should reject tampered ciphertext", () => {
    const payload = encryptText("ABC123456");
    payload[payload.length - 1] ^= 0xff;
    expect(() => decryptText(payload)).to.throw();
  });

  it("should mask all but the last 4 characters", () => {
    expect(maskNumber("12345678901")).to.equal("*******8901");
    expect(maskNumber("123")).to.equal("123");
  });
});
