import { expect } from "chai";
import { addValue } from "utils/money";
import { computeAmounts } from "./index";
import { CheckoutQuoteConfig } from "./types_orders";

const CONFIG: CheckoutQuoteConfig = {
  deliveryBaseFee: 500,
  deliveryPerKmFee: 150,
  deliveryMinFee: 500,
  deliveryMaxFee: 4_000,
  maxRoadDistance: 20_000,
  roadFactorBps: 13_000,
  serviceFee: 0,
};

const plate = (unitPrice: string, quantity = 1) => ({ unitPrice, quantity });

describe("computeAmounts()", () => {
  it("should charge base plus pro-rated per-km fee", () => {
    const amounts = computeAmounts([plate("2500", 2)], 3_400, CONFIG);

    expect(amounts).to.deep.equal({
      subtotal: "5000.000000",
      deliveryFee: "1010.000000",
      serviceFee: "0.000000",
      total: "6010.000000",
    });
  });

  it("should round the per-km part half-up to 2 dp", () => {
    const perMetre = { ...CONFIG, deliveryBaseFee: 0, deliveryMinFee: 0, deliveryPerKmFee: 1 };

    expect(computeAmounts([plate("100")], 5, perMetre).deliveryFee).to.equal("0.010000");
    expect(computeAmounts([plate("100")], 4, perMetre).deliveryFee).to.equal("0.000000");
  });

  it("should clamp the delivery fee to the minimum", () => {
    const amounts = computeAmounts([plate("1000")], 0, {
      ...CONFIG,
      deliveryBaseFee: 100,
      deliveryMinFee: 600,
    });

    expect(amounts.deliveryFee).to.equal("600.000000");
  });

  it("should clamp the delivery fee to the maximum", () => {
    const amounts = computeAmounts([plate("1000")], 30_000, CONFIG);

    expect(amounts.deliveryFee).to.equal("4000.000000");
  });

  it("should add the service fee to the total", () => {
    const amounts = computeAmounts([plate("1000")], 0, { ...CONFIG, serviceFee: 200 });

    expect(amounts.serviceFee).to.equal("200.000000");
    expect(amounts.total).to.equal("1700.000000");
  });

  it("should charge no service fee when it is zero", () => {
    const amounts = computeAmounts([plate("1000")], 1_000, CONFIG);

    expect(amounts.serviceFee).to.equal("0.000000");
    expect(amounts.subtotal).to.equal("1000.000000");
  });

  [
    { lines: [plate("2500.55", 3)], roadMeters: 7_777, config: CONFIG },
    { lines: [plate("0.01"), plate("999.99", 7)], roadMeters: 1, config: { ...CONFIG, serviceFee: 75 } },
    { lines: [plate("1234.56", 2)], roadMeters: 12_345, config: CONFIG },
    { lines: [plate("333.33", 3)], roadMeters: 25_000, config: { ...CONFIG, serviceFee: 1 } },
  ].forEach(({ lines, roadMeters, config }, index) => {
    it(`should make total equal subtotal + delivery fee + service fee (case ${index + 1})`, () => {
      const amounts = computeAmounts(lines, roadMeters, config);

      expect(addValue(amounts.subtotal, amounts.deliveryFee, amounts.serviceFee)).to.equal(amounts.total);
    });
  });
});
