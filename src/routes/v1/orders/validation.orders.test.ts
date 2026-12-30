import { expect } from "chai";
import { createCheckoutQuoteSchema } from "./validation.orders";

const COOK_ID = "cook-1";
const CART_ITEM_A = "6f1c2c2e-4a8b-4a55-9d0e-2b7f3f1a9c01";
const CART_ITEM_B = "6f1c2c2e-4a8b-4a55-9d0e-2b7f3f1a9c02";

describe("createCheckoutQuoteSchema", () => {
  it("should accept distinct cart item ids and lowercase them", () => {
    const { error, value } = createCheckoutQuoteSchema.validate({
      cookId: COOK_ID,
      cartItemIds: [CART_ITEM_A.toUpperCase(), CART_ITEM_B],
    });

    expect(error).to.equal(undefined);
    expect(value.cartItemIds).to.deep.equal([CART_ITEM_A, CART_ITEM_B]);
  });

  [
    { name: "missing cookId", body: { cartItemIds: [CART_ITEM_A] } },
    { name: "missing cartItemIds", body: { cookId: COOK_ID } },
    { name: "empty cartItemIds", body: { cookId: COOK_ID, cartItemIds: [] } },
    {
      name: "duplicate cart item ids",
      body: { cookId: COOK_ID, cartItemIds: [CART_ITEM_A, CART_ITEM_A.toUpperCase()] },
    },
    { name: "non-uuid cart item id", body: { cookId: COOK_ID, cartItemIds: ["abc"] } },
    {
      name: "the old items field",
      body: { cookId: COOK_ID, items: [{ listingId: CART_ITEM_A, quantity: 1 }] },
    },
    {
      name: "more than 20 cart items",
      body: {
        cookId: COOK_ID,
        cartItemIds: Array.from(
          { length: 21 },
          (_, i) => `6f1c2c2e-4a8b-4a55-9d0e-${String(i).padStart(12, "0")}`,
        ),
      },
    },
  ].forEach(({ name, body }) => {
    it(`should reject ${name}`, () => {
      expect(createCheckoutQuoteSchema.validate(body).error).to.not.equal(undefined);
    });
  });
});
