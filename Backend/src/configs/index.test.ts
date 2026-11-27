import { expect } from "chai";
import { minutesToTimespan } from "configs";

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
