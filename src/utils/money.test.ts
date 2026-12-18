import Big from "big.js";
import { expect } from "chai";
import {
  addValue,
  compareValue,
  koboToNaira,
  multiplyValue,
  negateValue,
  percentOfValue,
  calculateValue,
  subtractValue,
  toMoney,
} from "./money";

describe("toMoney() accepts exact numbers with up to 6 decimal places", () => {
  it("should normalise to 6 decimal places", () => {
    expect(toMoney("1500.25")).to.equal("1500.250000");
    expect(toMoney("00012.3")).to.equal("12.300000");
    expect(toMoney(-3)).to.equal("-3.000000");
  });

  it("should accept any exact form Big.js reads", () => {
    expect(toMoney("1e5")).to.equal("100000.000000");
    expect(toMoney(".5")).to.equal("0.500000");
    expect(toMoney("1.10000000")).to.equal("1.100000");
  });

  it("should reject text that is not a number instead of reading a prefix", () => {
    for (const bad of ["1,500", "12abc", "abc", "", " 1.5 ", "+1", NaN, Infinity]) {
      expect(() => toMoney(bad), String(bad)).to.throw("Invalid number");
    }
  });

  it("should round more than 6 decimal places half up", () => {
    expect(toMoney("1.1234565")).to.equal("1.123457");
    expect(toMoney("1.1234564")).to.equal("1.123456");
    expect(toMoney(0.1 + 0.2)).to.equal("0.300000");
  });

  it("should never print a negative zero", () => {
    expect(toMoney("-0")).to.equal("0.000000");
    expect(negateValue("0")).to.equal("0.000000");
    expect(subtractValue("1.5", "1.5")).to.equal("0.000000");
  });
});

describe("exact arithmetic", () => {
  it("should add, subtract and multiply without float error", () => {
    expect(addValue("0.1", "0.2")).to.equal("0.300000");
    expect(addValue()).to.equal("0.000000");
    expect(subtractValue("0.3", "0.1")).to.equal("0.200000");
    expect(multiplyValue("19.99", 3)).to.equal("59.970000");
    expect(() => multiplyValue("1", 1.5)).to.throw("multiplied by an integer");
  });

  it("should compare as -1, 0 or 1", () => {
    expect(compareValue("1.10", "1.1")).to.equal(0);
    expect(compareValue("-1", "0.000001")).to.equal(-1);
    expect(compareValue("10", "9.999999")).to.equal(1);
  });

  it("should convert kobo to naira, even if Big.DP is changed elsewhere", () => {
    expect(koboToNaira(150)).to.equal("1.500000");
    expect(koboToNaira(-1)).to.equal("-0.010000");
    expect(() => koboToNaira(1.5)).to.throw("invalid kobo amount");

    const dp = Big.DP;
    Big.DP = 0;
    try {
      expect(koboToNaira(150)).to.equal("1.500000");
    } finally {
      Big.DP = dp;
    }
  });
});

describe("percentOfValue() rounds half up to the given decimals", () => {
  it("should round to the requested places", () => {
    expect(percentOfValue("10.05", 50, 2)).to.equal("5.030000");
    expect(percentOfValue("10.04", 50, 2)).to.equal("5.020000");
    expect(percentOfValue("2.50", 100, 0)).to.equal("3.000000");
    expect(percentOfValue("-2.50", 100, 0)).to.equal("-3.000000");
  });

  it("should reject a non-integer percent or out-of-range decimals", () => {
    expect(() => percentOfValue("1", 1.5, 2)).to.throw("invalid percent/decimals");
    expect(() => percentOfValue("1", 1, 7)).to.throw("invalid percent/decimals");
    expect(() => percentOfValue("1", 1, 2.5)).to.throw("invalid percent/decimals");
  });
});

describe("calculateValue() multiplies money by a ratio and rounds half up to 2 decimals", () => {
  const cases: [string, number, number, string, string][] = [
    ["10% of 1000.00", 1000, 10000, "1000.00", "100.000000"],
    ["zero bps", 0, 10000, "1234.56", "0.000000"],
    ["10000 bps is the whole amount", 10000, 10000, "1234.56", "1234.560000"],
    ["rounds up at exactly .005", 1, 2, "0.01", "0.010000"],
    ["rounds 0.125 up to 0.13", 1250, 10000, "1.00", "0.130000"],
    ["rounds 0.1249 down to 0.12", 1249, 10000, "1.00", "0.120000"],
    ["per km fee from metres", 4321, 1000, "150", "648.150000"],
    ["negative rounds away from zero", 1, 2, "-0.01", "-0.010000"],
    ["non-terminating thirds", 1, 3, "1.00", "0.330000"],
    ["non-terminating rounds up", 1, 3, "0.02", "0.010000"],
    ["exact tie on 1.005 (floats give 1.00)", 1, 1, "1.005", "1.010000"],
  ];

  for (const [name, numerator, denominator, value, expected] of cases) {
    it(`should handle ${name}`, () => {
      expect(calculateValue(value, numerator, denominator)).to.equal(expected);
    });
  }

  it("should reject a non-integer or non-positive ratio", () => {
    expect(() => calculateValue("1", 1.5, 10000)).to.throw("invalid ratio");
    expect(() => calculateValue("1", 1, 0)).to.throw("invalid ratio");
  });
});
