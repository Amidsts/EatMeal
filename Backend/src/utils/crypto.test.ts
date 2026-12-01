import { expect } from "chai";
import { decryptKycValue, encryptKycValue } from "./crypto";

describe("crypto utils", () => {
  describe("encryptKycValue() / decryptKycValue() protect government ID numbers", () => {
    it("should round-trip the plain value", () => {
      expect(decryptKycValue(encryptKycValue("12345678901"))).to.equal("12345678901");
    });

    it("should produce a different ciphertext each time (random IV)", () => {
      expect(encryptKycValue("x").equals(encryptKycValue("x"))).to.equal(false);
    });

    it("should reject a tampered ciphertext", () => {
      const blob = encryptKycValue("12345678901");
      blob[blob.length - 1] ^= 0xff;
      expect(() => decryptKycValue(blob)).to.throw();
    });

    it("should reject an unknown key version", () => {
      const blob = encryptKycValue("x");
      blob[0] = 9;
      expect(() => decryptKycValue(blob)).to.throw(/key version/);
    });
  });
});
