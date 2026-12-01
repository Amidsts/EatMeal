import { expect } from "chai";
import { phoneNumberSchema } from "./phone";

describe("phoneNumberSchema normalises phone numbers to E.164", () => {
  it("should convert a local Nigerian number using the NG default", () => {
    expect(phoneNumberSchema.validate("08031234567").value).to.equal("+2348031234567");
  });

  it("should keep an international number in E.164", () => {
    expect(phoneNumberSchema.validate("+44 7911 123456").value).to.equal("+447911123456");
  });

  it("should reject a value that is not a phone number", () => {
    expect(phoneNumberSchema.validate("12").error).to.not.equal(undefined);
  });
});
