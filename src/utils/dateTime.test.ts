import { expect } from "chai";
import { countryTimezone, startOfDate } from "./dateTime";

describe("country timezone date helpers", () => {
  it("should map a country code to its timezone, case-insensitively", () => {
    expect(countryTimezone("NG")).to.equal("Africa/Lagos");
    expect(countryTimezone(" ng ")).to.equal("Africa/Lagos");
  });

  it("should throw for a country with no timezone", () => {
    expect(() => countryTimezone("ZZ")).to.throw(
      /no timezone configured for country ZZ/,
    );
  });

  it("should start a Lagos date at 23:00 UTC the day before", () => {
    expect(startOfDate("2026-12-15", "Africa/Lagos").toISOString()).to.equal(
      "2026-12-14T23:00:00.000Z",
    );
    expect(startOfDate("2027-01-01", "Africa/Lagos").toISOString()).to.equal(
      "2026-12-31T23:00:00.000Z",
    );
  });

  it("should follow DST in a zone that has it", () => {
    expect(startOfDate("2027-01-15", "America/New_York").toISOString()).to.equal(
      "2027-01-15T05:00:00.000Z",
    );
    expect(startOfDate("2027-07-15", "America/New_York").toISOString()).to.equal(
      "2027-07-15T04:00:00.000Z",
    );
    expect(startOfDate("2027-10-03", "Australia/Sydney").toISOString()).to.equal(
      "2027-10-02T14:00:00.000Z",
    );
  });
});
