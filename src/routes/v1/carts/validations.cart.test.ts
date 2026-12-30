import { expect } from "chai";
import {
  addCartItemSchema,
  cartItemIdParamSchema,
  getCartItemsSchema,
} from "./validations.cart";

const LISTING_ID = "6f1c2c2e-4a8b-4a55-9d0e-2b7f3f1a9c01";

describe("cart validation", () => {
  [0, 1, 1_000].forEach((quantity) => {
    it(`should accept quantity ${quantity}`, () => {
      const { error } = addCartItemSchema.validate({
        listingId: LISTING_ID,
        quantity,
      });
      expect(error).to.equal(undefined);
    });
  });

  [
    { name: "missing quantity", body: { listingId: LISTING_ID } },
    { name: "missing listingId", body: { quantity: 1 } },
    { name: "negative quantity", body: { listingId: LISTING_ID, quantity: -1 } },
    { name: "fractional quantity", body: { listingId: LISTING_ID, quantity: 1.5 } },
    { name: "quantity above 1000", body: { listingId: LISTING_ID, quantity: 1_001 } },
    { name: "non-uuid listingId", body: { listingId: "abc", quantity: 1 } },
  ].forEach(({ name, body }) => {
    it(`should reject ${name}`, () => {
      expect(addCartItemSchema.validate(body).error).to.not.equal(undefined);
    });
  });

  it("should default the page limit and convert query strings", () => {
    expect(getCartItemsSchema.validate({}).value.limit).to.equal(20);
    expect(getCartItemsSchema.validate({ limit: "5" }).value.limit).to.equal(5);
  });

  [0, 51].forEach((limit) => {
    it(`should reject limit ${limit}`, () => {
      expect(getCartItemsSchema.validate({ limit }).error).to.not.equal(undefined);
    });
  });

  it("should reject a non-uuid cartItemId", () => {
    expect(cartItemIdParamSchema.validate({ cartItemId: "abc" }).error).to.not.equal(undefined);
  });
});
