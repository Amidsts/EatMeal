import { expect } from "chai";
import sinon from "sinon";
import { ConfigKeys } from "controllers/config/configKeys";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { AddressEntity } from "models/address/address.entity";
import { AddressType } from "models/address/address.types";
import { CartEntity } from "models/cart/cart.entity";
import { CartItemEntity } from "models/cartItem/cart_item.entity";
import { KycStepEntity } from "models/kyc/kyc_step.entity";
import { KycStepStatus, ROLE_KYC_STEPS } from "models/kyc/kyc.types";
import { DishEntity } from "models/dishes/dishes.entity";
import { ListingEntity } from "models/listings/listings.entity";
import { ListingStatus } from "models/listings/listings.types";
import { CheckoutQuoteEntity } from "models/checkoutQuotes/checkout_quote.entity";
import { UserEntity } from "models/users/users.entity";
import { stubConfigDefaults } from "test/helpers/stubs";
import { startOfDate } from "utils/dateTime";
import { errors } from "utils/errors";
import { createCheckoutQuote } from "./index";

const NOW = new Date("2026-12-16T10:00:00.000Z");
const CUSTOMER_POINT = { latitude: 6.4474, longitude: 3.4747 };
const METRES_PER_DEGREE_LAT = 110_590;
const TZ = "Africa/Lagos";

let phoneSeq = 0;
async function makeUser(role: UserRole, status = UserStatus.ACTIVE) {
  phoneSeq += 1;
  const { id } = await UserEntity.createUser({
    email: `quote${phoneSeq}@example.com`,
    firstName: "Ada",
    lastName: "Obi",
    phoneNumber: `+23481000${String(phoneSeq).padStart(5, "0")}`,
  });
  await UserEntity.update({ id }, { role, status });
  return id;
}

async function makeCook({
  northMetres = 1_000,
  state = "Lagos",
  status = UserStatus.ACTIVE,
  kycComplete = true,
}: Partial<{
  northMetres: number;
  state: string;
  status: UserStatus;
  kycComplete: boolean;
}> = {}) {
  const cookId = await makeUser(UserRole.COOK, status);
  const kycSteps = ROLE_KYC_STEPS[UserRole.COOK]!;
  await KycStepEntity.save(
    (kycComplete ? kycSteps : kycSteps.slice(1)).map((step) => ({
      ownerId: cookId,
      step,
      status: KycStepStatus.VERIFIED,
    })),
  );
  await AddressEntity.save({
    userId: cookId,
    type: AddressType.KITCHEN_ADDRESS,
    street: "1 Kitchen Road",
    city: "Lekki",
    state,
    country: "NG",
    latitude: CUSTOMER_POINT.latitude + northMetres / METRES_PER_DEGREE_LAT,
    longitude: CUSTOMER_POINT.longitude,
    formattedAddress: "1 Kitchen Road",
  });
  return cookId;
}

async function makeListing(
  cookId: string,
  overrides: Partial<ListingEntity> & { date?: string } = {},
) {
  const { date = "2026-12-18", ...rest } = overrides;
  const dish = await Object.assign(new DishEntity(), {
    cookId,
    name: "Jollof rice",
    description: "Smoky party jollof",
    portionDescription: "1 plate",
    defaultPrice: "2500.000000",
  }).save();
  const deliveryDate = startOfDate(date, TZ);
  return Object.assign(new ListingEntity(), {
    dishId: dish.id,
    cookId,
    deliveryDate,
    orderDeadline: new Date(deliveryDate.getTime() - 12 * 3_600_000),
    pickupWindowStart: new Date(deliveryDate.getTime() + 12 * 3_600_000),
    pickupWindowEnd: new Date(deliveryDate.getTime() + 14 * 3_600_000),
    price: "2500.000000",
    maxPortion: 10,
    reservedPortions: 0,
    maxPortionsPerOrder: 3,
    status: ListingStatus.OPEN,
    publishedAt: NOW,
    ...rest,
  }).save();
}

describe("checkout quote", () => {
  let customerId: string;
  let config: ReturnType<typeof stubConfigDefaults>;

  const saveCustomerAddress = (overrides: Partial<AddressEntity> = {}) =>
    AddressEntity.save({
      userId: customerId,
      type: AddressType.DELIVERY_ADDRESS,
      street: "12 Admiralty Way",
      city: "Lekki",
      state: "Lagos",
      country: "NG",
      ...CUSTOMER_POINT,
      formattedAddress: "12 Admiralty Way, Lekki",
      ...overrides,
    });

  const addToCart = async (
    listing: ListingEntity,
    quantity = 1,
    userId = customerId,
  ) => {
    await CartEntity.upsert({ userId }, ["userId"]);
    const cart = await CartEntity.findOneByOrFail({ userId });
    await CartItemEntity.upsert(
      { cartId: cart.id, listingId: listing.id, quantity },
      ["cartId", "listingId"],
    );
    const item = await CartItemEntity.findOneByOrFail({
      cartId: cart.id,
      listingId: listing.id,
    });
    return item.id;
  };

  const quoteOne = async (listing: ListingEntity, quantity = 1) =>
    createCheckoutQuote({
      customerId,
      cookId: listing.cookId,
      cartItemIds: [await addToCart(listing, quantity)],
    });

  const rejection = (promise: Promise<unknown>) =>
    expect(promise).to.be.rejected.then((error: any) => error);

  beforeEach(async () => {
    sinon.useFakeTimers({ now: NOW, toFake: ["Date"] });
    config = stubConfigDefaults();
    customerId = await makeUser(UserRole.CUSTOMER);
    await saveCustomerAddress();
  });

  describe("happy path", () => {
    it("should price the items and store the snapshot in quotes", async () => {
      const cook = await makeCook({ northMetres: 2_000 });
      const a = await makeListing(cook);
      const b = await makeListing(cook, { price: "1000.500000" });

      const checkoutQuote = await createCheckoutQuote({
        customerId,
        cookId: cook,
        cartItemIds: [
          await addToCart(a, 2),
          await addToCart(b, 1),
        ],
      });

      expect(checkoutQuote.cookId).to.equal(cook);
      expect(checkoutQuote.items).to.deep.equal([
        {
          listingId: a.id,
          quantity: 2,
          unitPrice: "2500.000000",
          lineTotal: "5000.000000",
        },
        {
          listingId: b.id,
          quantity: 1,
          unitPrice: "1000.500000",
          lineTotal: "1000.500000",
        },
      ]);
      expect(checkoutQuote.straightLineDistance).to.be.within(1_990, 2_010);
      expect(checkoutQuote.roadDistance).to.equal(
        Math.round((checkoutQuote.straightLineDistance * 13_000) / 10_000),
      );
      expect(checkoutQuote.subtotal).to.equal("6000.500000");
      expect(checkoutQuote.timezone).to.equal(TZ);

      const stored = await CheckoutQuoteEntity.findOneByOrFail({ id: checkoutQuote.checkoutQuoteId });
      expect(stored).to.include({
        customerId,
        cookId: cook,
        timezone: TZ,
        currency: checkoutQuote.currency,
        straightLineDistance: checkoutQuote.straightLineDistance,
        roadDistance: checkoutQuote.roadDistance,
        subtotal: checkoutQuote.subtotal,
        deliveryFee: checkoutQuote.deliveryFee,
        serviceFee: checkoutQuote.serviceFee,
        total: checkoutQuote.total,
      });
      const deliveryAddress = await AddressEntity.findOneByOrFail({
        userId: customerId,
        type: AddressType.DELIVERY_ADDRESS,
      });
      expect(stored.deliveryAddressId).to.equal(deliveryAddress.id);
      expect(stored.deliveryDate.getTime()).to.equal(
        checkoutQuote.deliveryDate.getTime(),
      );
      expect(stored.items).to.deep.equal(checkoutQuote.items);
      expect(await CartItemEntity.count()).to.equal(2);
    });

    it("should price against the customer's latest delivery address", async () => {
      const cook = await makeCook({ northMetres: 1_000 });
      const listing = await makeListing(cook);
      await saveCustomerAddress({
        latitude: CUSTOMER_POINT.latitude + 5_000 / METRES_PER_DEGREE_LAT,
      });

      const checkoutQuote = await quoteOne(listing);

      expect(checkoutQuote.straightLineDistance).to.be.within(3_990, 4_010);
    });

    it("should issue a new quote id on every call", async () => {
      const listing = await makeListing(await makeCook());

      const first = await quoteOne(listing);
      const second = await quoteOne(listing);

      expect(first.checkoutQuoteId).to.not.equal(second.checkoutQuoteId);
      expect(first.total).to.equal(second.total);
    });
  });

  describe("validation", () => {
    it("should reject a cook with incomplete KYC with COOK_KYC_INCOMPLETE", async () => {
      const listing = await makeListing(await makeCook({ kycComplete: false }));

      const error = await rejection(quoteOne(listing));

      expect(error.statusCode).to.equal(422);
      expect(error.code).to.equal(errors.COOK_KYC_INCOMPLETE.code);
      expect(await CheckoutQuoteEntity.count()).to.equal(0);
    });

    it("should reject a listing that is not from the given cook with MIXED_COOK_LISTINGS", async () => {
      const listing = await makeListing(await makeCook());
      const otherCook = await makeCook();

      const error = await rejection(
        createCheckoutQuote({
          customerId,
          cookId: otherCook,
          cartItemIds: [await addToCart(listing, 1)],
        }),
      );

      expect(error.code).to.equal(errors.MIXED_COOK_LISTINGS.code);
    });

    it("should 404 CART_ITEM_NOT_FOUND for an unknown cart item", async () => {
      const listing = await makeListing(await makeCook());

      const error = await rejection(
        createCheckoutQuote({
          customerId,
          cookId: listing.cookId,
          cartItemIds: [
            await addToCart(listing, 1),
            "6f1c2c2e-4a8b-4a55-9d0e-2b7f3f1a9c01",
          ],
        }),
      );

      expect(error.statusCode).to.equal(404);
      expect(error.code).to.equal(errors.CART_ITEM_NOT_FOUND.code);
    });

    it("should 404 CART_ITEM_NOT_FOUND for another customer's cart item", async () => {
      const listing = await makeListing(await makeCook());
      const otherCustomer = await makeUser(UserRole.CUSTOMER);
      const cartItemId = await addToCart(listing, 1, otherCustomer);

      const error = await rejection(
        createCheckoutQuote({
          customerId,
          cookId: listing.cookId,
          cartItemIds: [cartItemId],
        }),
      );

      expect(error.statusCode).to.equal(404);
      expect(error.code).to.equal(errors.CART_ITEM_NOT_FOUND.code);
      expect(await CheckoutQuoteEntity.count()).to.equal(0);
    });

    it("should reject listings from different cooks with MIXED_COOK_LISTINGS", async () => {
      const a = await makeListing(await makeCook());
      const b = await makeListing(await makeCook());

      const error = await rejection(
        createCheckoutQuote({
          customerId,
          cookId: a.cookId,
          cartItemIds: [
            await addToCart(a, 1),
            await addToCart(b, 1),
          ],
        }),
      );

      expect(error.code).to.equal(errors.MIXED_COOK_LISTINGS.code);
    });

    it("should reject listings on different delivery dates with MIXED_COOK_LISTINGS", async () => {
      const cook = await makeCook();
      const a = await makeListing(cook, { date: "2026-12-18" });
      const b = await makeListing(cook, { date: "2026-12-19" });

      const error = await rejection(
        createCheckoutQuote({
          customerId,
          cookId: cook,
          cartItemIds: [
            await addToCart(a, 1),
            await addToCart(b, 1),
          ],
        }),
      );

      expect(error.code).to.equal(errors.MIXED_COOK_LISTINGS.code);
    });

    [
      { name: "DRAFT", overrides: { status: ListingStatus.DRAFT } },
      {
        name: "SOLD_OUT",
        overrides: { status: ListingStatus.SOLD_OUT, reservedPortions: 10 },
      },
      { name: "CANCELLED", overrides: { status: ListingStatus.CANCELLED } },
      { name: "deadline exactly now", overrides: { orderDeadline: NOW } },
    ].forEach(({ name, overrides }) => {
      it(`should reject a ${name} listing with LISTING_NOT_OPEN`, async () => {
        const listing = await makeListing(await makeCook(), overrides);

        const error = await rejection(quoteOne(listing));

        expect(error.statusCode).to.equal(422);
        expect(error.code).to.equal(errors.LISTING_NOT_OPEN.code);
      });
    });

    it("should reject a listing of a suspended cook with LISTING_NOT_OPEN", async () => {
      const listing = await makeListing(
        await makeCook({ status: UserStatus.SUSPENDED }),
      );

      const error = await rejection(quoteOne(listing));

      expect(error.code).to.equal(errors.LISTING_NOT_OPEN.code);
    });

    it("should allow exactly the per-order limit and reject one more", async () => {
      const listing = await makeListing(await makeCook(), {
        maxPortionsPerOrder: 3,
      });

      await quoteOne(listing, 3);
      const error = await rejection(quoteOne(listing, 4));

      expect(error.code).to.equal(errors.ORDER_PORTION_LIMIT_EXCEEDED.code);
    });

    it("should allow exactly the remaining portions and reject one more", async () => {
      const listing = await makeListing(await makeCook(), {
        maxPortion: 10,
        reservedPortions: 8,
        maxPortionsPerOrder: 5,
      });

      await quoteOne(listing, 2);
      const error = await rejection(quoteOne(listing, 3));

      expect(error.code).to.equal(errors.ORDER_INSUFFICIENT_PORTIONS.code);
    });

    it("should reject a kitchen in another state with PRICING_OUT_OF_RANGE", async () => {
      const listing = await makeListing(await makeCook({ state: "Ogun" }));

      const error = await rejection(quoteOne(listing));

      expect(error.code).to.equal(errors.PRICING_OUT_OF_RANGE.code);
    });

    it("should allow a road distance exactly at the cap and reject one metre over", async () => {
      const listing = await makeListing(await makeCook({ northMetres: 3_000 }));
      const { roadDistance } = await quoteOne(listing);

      config.number
        .withArgs(ConfigKeys.MAX_DELIVERY_DISTANCE_M)
        .resolves(roadDistance);
      await quoteOne(listing);

      config.number
        .withArgs(ConfigKeys.MAX_DELIVERY_DISTANCE_M)
        .resolves(roadDistance - 1);
      const error = await rejection(quoteOne(listing));

      expect(error.code).to.equal(errors.PRICING_OUT_OF_RANGE.code);
    });

    it("should 404 ADDRESS_NOT_FOUND when the customer has no delivery address", async () => {
      await AddressEntity.delete({ userId: customerId });
      const listing = await makeListing(await makeCook());

      const error = await rejection(quoteOne(listing));

      expect(error.statusCode).to.equal(404);
      expect(error.code).to.equal(errors.ADDRESS_NOT_FOUND.code);
    });

    it("should reject an address in an unsupported country with ADDRESS_NOT_SUPPORTED", async () => {
      await saveCustomerAddress({ country: "ZZ" });
      const listing = await makeListing(await makeCook());

      const error = await rejection(quoteOne(listing));

      expect(error.code).to.equal(errors.ADDRESS_NOT_SUPPORTED.code);
    });

    it("should not store anything when validation fails", async () => {
      const listing = await makeListing(await makeCook(), {
        status: ListingStatus.DRAFT,
      });

      await rejection(quoteOne(listing));

      expect(await CheckoutQuoteEntity.count()).to.equal(0);
    });
  });

  it("should fail the request when the quote cannot be stored", async () => {
    sinon.stub(CheckoutQuoteEntity, "save").rejects(new Error("db down"));
    const listing = await makeListing(await makeCook());

    const error = await rejection(quoteOne(listing));

    expect(error.message).to.equal("db down");
  });
});
