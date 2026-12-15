import { expect } from "chai";
import { addLagosDays, lagosDateOf, startOfLagosDate } from "./dateTime";

describe("Africa/Lagos date helpers (fixed UTC+1)", () => {
  it("should put 23:30 UTC on the next Lagos day", () => {
    expect(lagosDateOf(new Date("2026-12-14T23:30:00Z"))).to.equal("2026-12-15");
  });

  it("should keep 22:59 UTC on the same Lagos day", () => {
    expect(lagosDateOf(new Date("2026-12-14T22:59:59Z"))).to.equal("2026-12-14");
  });

  it("should start a Lagos date at 23:00 UTC the day before", () => {
    expect(startOfLagosDate("2026-12-15").toISOString()).to.equal("2026-12-14T23:00:00.000Z");
  });

  it("should round-trip the start of a Lagos date", () => {
    expect(lagosDateOf(startOfLagosDate("2027-01-01"))).to.equal("2027-01-01");
  });

  it("should add days across month and year ends", () => {
    expect(addLagosDays("2026-12-31", 1)).to.equal("2027-01-01");
    expect(addLagosDays("2027-03-01", -1)).to.equal("2027-02-28");
  });
});
