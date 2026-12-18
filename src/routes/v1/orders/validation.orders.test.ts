import { expect } from "chai";
import { createQuoteSchema } from "./validation.orders";

const LISTING_A = "6f1c2c2e-4a8b-4a55-9d0e-2b7f3f1a9c01";
const LISTING_B = "6f1c2c2e-4a8b-4a55-9d0e-2b7f3f1a9c02";

describe("createQuoteSchema", () => {
  it("should accept items with distinct listings and positive quantities", () => {
    const { error } = createQuoteSchema.validate({
      items: [
        { listingId: LISTING_A, quantity: 2 },
        { listingId: LISTING_B, quantity: 1 },
      ],
    });

    expect(error).to.equal(undefined);
  });

  [
    { name: "missing items", body: {} },
    { name: "empty items", body: { items: [] } },
    {
      name: "duplicate listing ids",
      body: { items: [{ listingId: LISTING_A, quantity: 1 }, { listingId: LISTING_A, quantity: 2 }] },
    },
    { name: "zero quantity", body: { items: [{ listingId: LISTING_A, quantity: 0 }] } },
    { name: "fractional quantity", body: { items: [{ listingId: LISTING_A, quantity: 1.5 }] } },
    { name: "non-uuid listing id", body: { items: [{ listingId: "abc", quantity: 1 }] } },
    { name: "addressId field", body: { addressId: LISTING_B, items: [{ listingId: LISTING_A, quantity: 1 }] } },
    {
      name: "more than 20 items",
      body: {
        items: Array.from({ length: 21 }, (_, i) => ({
          listingId: `6f1c2c2e-4a8b-4a55-9d0e-${String(i).padStart(12, "0")}`,
          quantity: 1,
        })),
      },
    },
  ].forEach(({ name, body }) => {
    it(`should reject ${name}`, () => {
      expect(createQuoteSchema.validate(body).error).to.not.equal(undefined);
    });
  });
});
