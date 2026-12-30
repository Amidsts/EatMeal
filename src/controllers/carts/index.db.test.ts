import { expect } from "chai";
import { randomUUID } from "crypto";
import sinon from "sinon";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { AddressEntity } from "models/address/address.entity";
import { AddressType } from "models/address/address.types";
import { CartEntity } from "models/cart/cart.entity";
import { CartItemEntity } from "models/cartItem/cart_item.entity";
import { DishEntity } from "models/dishes/dishes.entity";
import { KycStepEntity } from "models/kyc/kyc_step.entity";
import { KycStepStatus, ROLE_KYC_STEPS } from "models/kyc/kyc.types";
import { ListingEntity } from "models/listings/listings.entity";
import { ListingStatus } from "models/listings/listings.types";
import { UserEntity } from "models/users/users.entity";
import { startOfDate } from "utils/dateTime";
import { errors } from "utils/errors";
import { addCartItem, getCartItems, removeCartItem } from "./index";

const NOW = new Date("2026-12-16T10:00:00.000Z");
const HOUR_MS = 3_600_000;

let phoneSeq = 0;
async function makeUser(role: UserRole, status = UserStatus.ACTIVE) {
  phoneSeq += 1;
  const { id } = await UserEntity.createUser({
    email: `cart${phoneSeq}@example.com`,
    firstName: "Ada",
    lastName: "Obi",
    phoneNumber: `+23483000${String(phoneSeq).padStart(5, "0")}`,
    role,
    status,
  });
  return id;
}

async function makeCook({ kycComplete = true } = {}) {
  const cookId = await makeUser(UserRole.COOK);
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
    state: "Lagos",
    country: "NG",
    latitude: 6.4474,
    longitude: 3.4747,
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
  const deliveryDate = startOfDate(date, "Africa/Lagos");
  return Object.assign(new ListingEntity(), {
    dishId: dish.id,
    cookId,
    deliveryDate,
    orderDeadline: new Date(deliveryDate.getTime() - 12 * HOUR_MS),
    pickupWindowStart: new Date(deliveryDate.getTime() + 12 * HOUR_MS),
    pickupWindowEnd: new Date(deliveryDate.getTime() + 14 * HOUR_MS),
    price: "2500.000000",
    maxPortion: 10,
    reservedPortions: 0,
    maxPortionsPerOrder: 3,
    status: ListingStatus.OPEN,
    publishedAt: NOW,
    ...rest,
  }).save();
}

describe("cart", () => {
  let customerId: string;
  let cookId: string;

  const add = (listingId: string, quantity = 1, userId = customerId) =>
    addCartItem({ customerId: userId, listingId, quantity });

  const expectRejection = async (
    promise: Promise<unknown>,
    { code }: { code: string },
    statusCode: number,
  ) => {
    const error: any = await promise.then(
      () => null,
      (reason) => reason,
    );
    expect(error).to.include({ code, statusCode });
  };

  beforeEach(async () => {
    sinon.useFakeTimers({ now: NOW, toFake: ["Date"] });
    customerId = await makeUser(UserRole.CUSTOMER);
    cookId = await makeCook();
  });

  describe("addCartItem", () => {
    it("should create the cart and item without reserving portions", async () => {
      const listing = await makeListing(cookId);

      const item = await add(listing.id, 2);

      const cart = await CartEntity.findOneByOrFail({ userId: customerId });
      const stored = await CartItemEntity.findOneByOrFail({ id: item!.id });
      expect(stored).to.include({ cartId: cart.id, listingId: listing.id, quantity: 2 });
      await listing.reload();
      expect(listing.reservedPortions).to.equal(0);
    });

    it("should replace the quantity and keep the item id", async () => {
      const listing = await makeListing(cookId);

      const first = await add(listing.id, 1);
      const second = await add(listing.id, 3);

      expect(second!.id).to.equal(first!.id);
      const items = await CartItemEntity.find();
      expect(items.map((item) => item.quantity)).to.deep.equal([3]);
    });

    it("should let two customers hold the same listing", async () => {
      const listing = await makeListing(cookId);
      const otherCustomer = await makeUser(UserRole.CUSTOMER);

      await add(listing.id, 2);
      await add(listing.id, 1, otherCustomer);

      const items = await CartItemEntity.find({ order: { quantity: "ASC" } });
      expect(items.map((item) => item.quantity)).to.deep.equal([1, 2]);
    });

    it("should accept the exact per-order limit and remaining portions", async () => {
      const listing = await makeListing(cookId, { reservedPortions: 7 });
      expect((await add(listing.id, 3))!.quantity).to.equal(3);
    });

    it("should reject a missing listing", async () => {
      await expectRejection(add(randomUUID()), errors.LISTING_NOT_FOUND, 404);
      expect(await CartEntity.count()).to.equal(0);
    });

    const rejectedListings: {
      name: string;
      overrides: Partial<ListingEntity> & { date?: string };
      quantity?: number;
      error: { message: string; code: string };
      statusCode?: number;
    }[] = [
      {
        name: "draft listing",
        overrides: { status: ListingStatus.DRAFT },
        error: errors.LISTING_NOT_FOUND,
        statusCode: 404,
      },
      ...[
        ListingStatus.SOLD_OUT,
        ListingStatus.CLOSED,
        ListingStatus.CANCELLED,
        ListingStatus.COMPLETED,
      ].map((status) => ({
        name: `${status} listing`,
        overrides: { status },
        error: errors.LISTING_NOT_OPEN,
      })),
      {
        name: "listing at its order deadline",
        overrides: { orderDeadline: NOW },
        error: errors.LISTING_NOT_OPEN,
      },
      {
        name: "listing with a past delivery date",
        overrides: {
          date: "2026-12-15",
          orderDeadline: new Date(NOW.getTime() + HOUR_MS),
        },
        error: errors.LISTING_NOT_OPEN,
      },
      {
        name: "unsupported currency",
        overrides: { currency: "USD" as any },
        error: errors.LISTING_CURRENCY_UNSUPPORTED,
      },
      {
        name: "quantity above the per-order limit",
        overrides: {},
        quantity: 4,
        error: errors.ORDER_PORTION_LIMIT_EXCEEDED,
      },
      {
        name: "quantity above the remaining portions",
        overrides: { reservedPortions: 8 },
        quantity: 3,
        error: errors.ORDER_INSUFFICIENT_PORTIONS,
      },
    ];
    rejectedListings.forEach(
      ({ name, overrides, quantity = 1, error, statusCode = 422 }) => {
        it(`should reject ${name}`, async () => {
          const listing = await makeListing(cookId, overrides);
          await expectRejection(add(listing.id, quantity), error, statusCode);
          expect(await CartEntity.count()).to.equal(0);
        });
      },
    );

    [
      { name: "a suspended cook", change: { status: UserStatus.SUSPENDED } },
      { name: "an owner who is not a cook", change: { role: UserRole.RIDER } },
    ].forEach(({ name, change }) => {
      it(`should reject ${name}`, async () => {
        const listing = await makeListing(cookId);
        await UserEntity.update({ id: cookId }, change);
        await expectRejection(add(listing.id), errors.LISTING_NOT_OPEN, 422);
      });
    });

    it("should reject a cook with incomplete KYC", async () => {
      const listing = await makeListing(await makeCook({ kycComplete: false }));
      await expectRejection(add(listing.id), errors.COOK_KYC_INCOMPLETE, 422);
    });
  });

  describe("addCartItem with quantity 0", () => {
    it("should remove only the customer's item, even on a closed listing", async () => {
      const listing = await makeListing(cookId);
      const otherCustomer = await makeUser(UserRole.CUSTOMER);
      await add(listing.id);
      const otherItem = await add(listing.id, 1, otherCustomer);
      await ListingEntity.update({ id: listing.id }, { status: ListingStatus.CLOSED });

      expect(await add(listing.id, 0)).to.equal(null);

      const items = await CartItemEntity.find();
      expect(items.map((item) => item.id)).to.deep.equal([otherItem!.id]);
    });

    it("should succeed when the item is absent", async () => {
      expect(await add(randomUUID(), 0)).to.equal(null);
    });
  });

  describe("concurrency and retries", () => {
    it("should keep one cart and one item for concurrent adds of a listing", async () => {
      const listing = await makeListing(cookId);

      const added = await Promise.all([1, 2, 3, 1, 2].map((q) => add(listing.id, q)));

      expect(new Set(added.map((item) => item!.id)).size).to.equal(1);
      expect(await CartEntity.count()).to.equal(1);
      expect(await CartItemEntity.count()).to.equal(1);
    });

    it("should keep one cart for concurrent adds of different listings", async () => {
      const [a, b] = [await makeListing(cookId), await makeListing(cookId)];

      await Promise.all([add(a.id), add(b.id)]);

      expect(await CartEntity.count()).to.equal(1);
      expect(await CartItemEntity.count()).to.equal(2);
    });

    it("should finish on retry after the item write fails", async () => {
      const listing = await makeListing(cookId);
      const upsert = sinon.stub(CartItemEntity, "upsert").rejects(new Error("db down"));
      const error = await add(listing.id).catch((reason) => reason);
      expect(error.message).to.equal("db down");
      expect(await CartEntity.count()).to.equal(1);
      expect(await CartItemEntity.count()).to.equal(0);
      upsert.restore();

      await add(listing.id);

      expect(await CartEntity.count()).to.equal(1);
      expect(await CartItemEntity.count()).to.equal(1);
    });
  });

  describe("getCartItems", () => {
    it("should return an empty cart", async () => {
      expect(await getCartItems({ customerId, limit: 20 })).to.deep.equal({
        groups: [],
        nextCursor: null,
      });
    });

    it("should group by cook and delivery date with subtotals", async () => {
      const a = await makeListing(cookId);
      const b = await makeListing(cookId, { price: "1000.500000" });
      const later = await makeListing(cookId, { date: "2026-12-19" });
      await add(a.id, 2);
      await add(b.id, 1);
      await add(later.id, 1);
      await add(a.id, 1, await makeUser(UserRole.CUSTOMER));

      const { groups } = await getCartItems({ customerId, limit: 20 });

      expect(groups.map((group) => group.items.length)).to.deep.equal([2, 1]);
      expect(groups[0]).to.deep.include({
        subtotal: "6000.500000",
        currency: "NGN",
        timezone: "Africa/Lagos",
        deliveryDate: a.deliveryDate,
        cook: { id: cookId, kitchenName: null, photo: null },
      });
      expect(groups[0].items.find((item) => item.listingId === a.id)).to.include({
        quantity: 2,
        unitPrice: "2500.000000",
        lineTotal: "5000.000000",
        availableQuantity: 3,
        isAvailable: true,
      });
    });

    it("should page whole groups without gaps or repeats", async () => {
      const otherCook = await makeCook();
      const listings: ListingEntity[] = [];
      for (const cook of [cookId, otherCook]) {
        for (const date of ["2026-12-18", "2026-12-18", "2026-12-19"]) {
          listings.push(await makeListing(cook, { date }));
        }
      }
      for (const listing of listings) await add(listing.id);

      const pages: Awaited<ReturnType<typeof getCartItems>>[] = [];
      let cursor: string | undefined;
      do {
        const page = await getCartItems({ customerId, cursor, limit: 1 });
        pages.push(page);
        cursor = page.nextCursor ?? undefined;
      } while (cursor && pages.length < 10);

      expect(pages.map((page) => page.groups.length)).to.deep.equal([1, 1, 1, 1]);
      expect(pages.map((page) => page.groups[0].items.length)).to.deep.equal([2, 2, 1, 1]);
      const listingIds = pages.flatMap((page) =>
        page.groups[0].items.map((item) => item.listingId),
      );
      expect(listingIds).to.have.members(listings.map((listing) => listing.id));
    });

    it("should keep stale items and flag them", async () => {
      const closed = await makeListing(cookId);
      const scarce = await makeListing(cookId);
      await add(closed.id, 2);
      await add(scarce.id, 3);
      await ListingEntity.update({ id: closed.id }, { status: ListingStatus.CLOSED });
      await ListingEntity.update({ id: scarce.id }, { reservedPortions: 9 });

      const { groups } = await getCartItems({ customerId, limit: 20 });

      const itemFor = (listingId: string) =>
        groups[0].items.find((item) => item.listingId === listingId);
      expect(itemFor(closed.id)).to.include({ availableQuantity: 0, isAvailable: false });
      expect(itemFor(scarce.id)).to.include({ availableQuantity: 1, isAvailable: false });
    });

    [
      "not-json",
      Buffer.from("null").toString("base64url"),
      Buffer.from(JSON.stringify({ deliveryDate: "nope", cookId: "x" })).toString("base64url"),
      Buffer.from(JSON.stringify({ deliveryDate: NOW })).toString("base64url"),
    ].forEach((cursor) => {
      it(`should reject the invalid cursor ${cursor}`, async () => {
        await expectRejection(
          getCartItems({ customerId, cursor, limit: 20 }),
          errors.COMMON_INVALID_CURSOR,
          400,
        );
      });
    });
  });

  describe("removeCartItem", () => {
    it("should remove the item once", async () => {
      const item = await add((await makeListing(cookId)).id);

      await removeCartItem(customerId, item!.id);

      expect(await CartItemEntity.count()).to.equal(0);
      await expectRejection(
        removeCartItem(customerId, item!.id),
        errors.CART_ITEM_NOT_FOUND,
        404,
      );
    });

    it("should not remove another customer's item", async () => {
      const item = await add((await makeListing(cookId)).id);
      const otherCustomer = await makeUser(UserRole.CUSTOMER);

      await expectRejection(
        removeCartItem(otherCustomer, item!.id),
        errors.CART_ITEM_NOT_FOUND,
        404,
      );
      expect(await CartItemEntity.count()).to.equal(1);
    });
  });
});
