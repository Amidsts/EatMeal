import { expect } from "chai";
import sinon from "sinon";
import { UserRole } from "controllers/users/types_users";
import { AddressEntity } from "models/address/address.entity";
import { AddressType } from "models/address/address.types";
import { AppDataSource } from "models/datasource";
import { DishEntity } from "models/dishes/dishes.entity";
import { DietaryTag, DishStatus } from "models/dishes/dishes.types";
import { ListingEntity } from "models/listings/listings.entity";
import { ListingStatus } from "models/listings/listings.types";
import { UserEntity } from "models/users/users.entity";
import { stubConfigDefaults } from "test/helpers/stubs";
import { errors } from "utils/errors";
import { CreateListingInput, ListingPatch } from "./types_listings";
import {
  createListing,
  getListing,
  getListings,
  publishListing,
  updateListing,
} from ".";

const NOW = new Date("2026-12-15T10:00:00.000Z");

async function makeCook(
  phone: string,
  { kitchen = true, city = "Lagos" } = {},
) {
  const { id } = await UserEntity.createUser({
    email: `${phone}@example.com`,
    firstName: "Ada",
    lastName: "Obi",
    phoneNumber: phone,
  });
  await UserEntity.update({ id }, { role: UserRole.COOK });
  if (kitchen) {
    await AddressEntity.save({
      userId: id,
      type: AddressType.KITCHEN_ADDRESS,
      street: "12 Admiralty Way",
      city,
      state: "Lagos",
      country: "NG",
      latitude: 6.4474,
      longitude: 3.4747,
      formattedAddress: "12 Admiralty Way, Lekki, Lagos",
    });
  }
  return id;
}

async function makeDish(cookId: string, overrides: Partial<DishEntity> = {}) {
  return Object.assign(new DishEntity(), {
    cookId,
    name: "Jollof rice",
    description: "Smoky party jollof",
    portionDescription: "1 plate",
    defaultPrice: "2500.000000",
    dietaryTags: [DietaryTag.SPICY],
    allergens: ["pepper"],
    ...overrides,
  }).save();
}

function input(
  dishId: string,
  overrides: Partial<CreateListingInput> = {},
): CreateListingInput {
  return {
    dishId,
    deliveryDate: "2026-12-18",
    orderDeadline: "2026-12-17T13:00",
    pickupWindowStart: "2026-12-18T12:00",
    pickupWindowEnd: "2026-12-18T14:00",
    maxPortion: 10,
    maxPortionsPerOrder: 3,
    ...overrides,
  };
}

function update(
  cookId: string,
  listingId: string,
  overrides: Partial<ListingPatch> & { version: number },
) {
  return updateListing({
    cookId,
    listingId,
    deliveryDate: "2026-12-18",
    orderDeadline: "2026-12-17T13:00",
    pickupWindowStart: "2026-12-18T12:00",
    pickupWindowEnd: "2026-12-18T14:00",
    price: 2500,
    maxPortion: 10,
    maxPortionsPerOrder: 3,
    ...overrides,
  });
}

async function setRow(listingId: string, sql: string) {
  await AppDataSource.query(`UPDATE listings SET ${sql} WHERE id = $1`, [
    listingId,
  ]);
}

function rejectsWith(
  promise: Promise<unknown>,
  error: { message: string },
  statusCode: number,
) {
  return expect(promise)
    .to.be.rejectedWith(error.message)
    .and.eventually.include({ statusCode });
}

describe("cook listings controller", () => {
  let cook: string;
  let dish: DishEntity;

  beforeEach(async () => {
    sinon.useFakeTimers({ now: NOW, toFake: ["Date"] });
    stubConfigDefaults();
    cook = await makeCook("+2348000000001");
    dish = await makeDish(cook);
  });

  describe("createListing()", () => {
    it("should create a DRAFT with the dish price and currency", async () => {
      const listing = await createListing(cook, input(dish.id));
      const row = await ListingEntity.findOneByOrFail({ id: listing.id });

      expect(listing.timezone).to.equal("Africa/Lagos");
      expect(row).to.include({
        status: ListingStatus.DRAFT,
        version: 1,
        reservedPortions: 0,
        price: "2500.000000",
        currency: "NGN",
      });
      expect(row.deliveryDate.toISOString()).to.equal(
        "2026-12-17T23:00:00.000Z",
      );
      expect(row.orderDeadline.toISOString()).to.equal(
        "2026-12-17T12:00:00.000Z",
      );
      expect(row.pickupWindowStart.toISOString()).to.equal(
        "2026-12-18T11:00:00.000Z",
      );
      expect(row.pickupWindowEnd.toISOString()).to.equal(
        "2026-12-18T13:00:00.000Z",
      );
    });

    it("should use the given price over the dish price", async () => {
      const listing = await createListing(
        cook,
        input(dish.id, { price: 3000.5 }),
      );
      expect(
        (await ListingEntity.findOneByOrFail({ id: listing.id })).price,
      ).to.equal("3000.500000");
    });

    it("should refuse an archived dish", async () => {
      await DishEntity.update({ id: dish.id }, { status: DishStatus.ARCHIVED });
      await rejectsWith(
        createListing(cook, input(dish.id)),
        errors.DISH_ARCHIVED,
        409,
      );
    });

    it("should report another cook's dish as not found", async () => {
      const other = await makeCook("+2348000000002");
      await rejectsWith(
        createListing(other, input(dish.id)),
        errors.DISH_NOT_FOUND,
        404,
      );
    });

    it("should refuse when the cook has no kitchen address", async () => {
      const bare = await makeCook("+2348000000003", { kitchen: false });
      const bareDish = await makeDish(bare);
      await rejectsWith(
        createListing(bare, input(bareDish.id)),
        errors.COOK_KITCHEN_ADDRESS_MISSING,
        422,
      );
    });

    it("should refuse a second listing for the same dish and date, and allow it once the first is CANCELLED", async () => {
      const first = await createListing(cook, input(dish.id));
      await rejectsWith(
        createListing(cook, input(dish.id)),
        errors.LISTING_DUPLICATE,
        409,
      );
      expect(await ListingEntity.countBy({ dishId: dish.id })).to.equal(1);

      await setRow(first.id, `status = 'CANCELLED'`);
      await createListing(cook, input(dish.id));
      expect(await ListingEntity.countBy({ dishId: dish.id })).to.equal(2);
    });

    it("should create one listing and refuse the other of two racing creates with 409", async () => {
      const results = await Promise.allSettled([
        createListing(cook, input(dish.id)),
        createListing(cook, input(dish.id)),
      ]);

      const rejected = results.filter((r) => r.status === "rejected");
      expect(rejected).to.have.length(1);
      expect((rejected[0] as PromiseRejectedResult).reason).to.include({
        message: errors.LISTING_DUPLICATE.message,
        statusCode: 409,
      });
      expect(await ListingEntity.countBy({ dishId: dish.id })).to.equal(1);
    });

    for (const [label, overrides] of [
      [
        "a pickup window ending before it starts",
        { pickupWindowEnd: "2026-12-18T11:00" },
      ],
      [
        "a pickup window starting before the delivery date",
        { pickupWindowStart: "2026-12-17T23:59" },
      ],
      [
        "a pickup window ending after the delivery date",
        { pickupWindowEnd: "2026-12-19T00:01" },
      ],
      [
        "maxPortionsPerOrder above maxPortion",
        { maxPortion: 2, maxPortionsPerOrder: 3 },
      ],
      ["an order deadline that is now", { orderDeadline: "2026-12-15T11:00" }],
      [
        "an order deadline at the start of the delivery date",
        { orderDeadline: "2026-12-18T00:00" },
      ],
      [
        "a delivery date before today",
        {
          deliveryDate: "2026-12-14",
          pickupWindowStart: "2026-12-14T12:00",
          pickupWindowEnd: "2026-12-14T14:00",
        },
      ],
      [
        "today's delivery date",
        {
          deliveryDate: "2026-12-15",
          pickupWindowStart: "2026-12-15T13:00",
          pickupWindowEnd: "2026-12-15T14:00",
        },
      ],
    ] as const) {
      it(`should reject ${label} with 400`, async () => {
        await expect(
          createListing(cook, input(dish.id, overrides)),
        ).to.be.rejected.and.eventually.include({ statusCode: 400 });
      });
    }

    it("should accept tomorrow's delivery date", async () => {
      await createListing(
        cook,
        input(dish.id, {
          deliveryDate: "2026-12-16",
          orderDeadline: "2026-12-15T20:00",
          pickupWindowStart: "2026-12-16T00:00",
          pickupWindowEnd: "2026-12-16T14:00",
        }),
      );
    });

    it("should accept a pickup window covering the whole delivery date", async () => {
      await createListing(
        cook,
        input(dish.id, {
          pickupWindowStart: "2026-12-18T00:00",
          pickupWindowEnd: "2026-12-19T00:00",
        }),
      );
    });

    it("should have the database reject reserved portions above the max (CHECK)", async () => {
      const listing = await createListing(cook, input(dish.id));
      await expect(
        setRow(listing.id, `reserved_portions = 11`),
      ).to.be.rejectedWith(/CHK_listings_reserved_portions_range/);
    });
  });

  describe("publishListing()", () => {
    async function draft(overrides: Partial<CreateListingInput> = {}) {
      return createListing(cook, input(dish.id, overrides));
    }

    it("should open a valid draft, stamp published_at and bump version", async () => {
      const listing = await draft();

      const published = await publishListing(cook, listing.id, 1);

      expect(published).to.include({
        status: ListingStatus.OPEN,
        version: 2,
        timezone: "Africa/Lagos",
      });
      expect(published.publishedAt?.getTime()).to.equal(NOW.getTime());
    });

    it("should accept a delivery date max_days_ahead out and refuse the day after", async () => {
      const lastDay = await draft({
        deliveryDate: "2026-12-29",
        pickupWindowStart: "2026-12-29T12:00",
        pickupWindowEnd: "2026-12-29T14:00",
      });
      await publishListing(cook, lastDay.id, 1);

      const tooFar = await createListing(
        cook,
        input((await makeDish(cook)).id, {
          deliveryDate: "2026-12-30",
          pickupWindowStart: "2026-12-30T12:00",
          pickupWindowEnd: "2026-12-30T14:00",
        }),
      );
      await rejectsWith(
        publishListing(cook, tooFar.id, 1),
        errors.DELIVERY_DATE_OUT_OF_RANGE,
        422,
      );
    });

    it("should accept a deadline exactly min_open_window_hours away and refuse 1 minute less", async () => {
      const tooSoon = await draft({ orderDeadline: "2026-12-15T12:59" });
      await rejectsWith(
        publishListing(cook, tooSoon.id, 1),
        errors.ORDER_DEADLINE_INVALID,
        422,
      );

      await update(cook, tooSoon.id, {
        version: 1,
        orderDeadline: "2026-12-15T13:00",
      });
      await publishListing(cook, tooSoon.id, 2);
    });

    it("should publish whatever city the kitchen is in", async () => {
      const abujaCook = await makeCook("+2348000000004", { city: "Abuja" });
      const abujaListing = await createListing(
        abujaCook,
        input((await makeDish(abujaCook)).id),
      );

      const published = await publishListing(abujaCook, abujaListing.id, 1);

      expect(published.status).to.equal(ListingStatus.OPEN);
    });

    it("should refuse to publish once the kitchen address is gone", async () => {
      const listing = await draft();
      await AddressEntity.delete({ userId: cook });

      await rejectsWith(
        publishListing(cook, listing.id, 1),
        errors.COOK_KITCHEN_ADDRESS_MISSING,
        422,
      );
    });

    it("should refuse a stale version and a listing that is already published", async () => {
      const listing = await draft();
      await rejectsWith(
        publishListing(cook, listing.id, 7),
        errors.COMMON_CONFLICT,
        409,
      );

      await publishListing(cook, listing.id, 1);
      await rejectsWith(
        publishListing(cook, listing.id, 2),
        { message: "only listings in draft can be published" },
        409,
      );
    });

    it("should let exactly one of two concurrent publishes win", async () => {
      const listing = await draft();

      const results = await Promise.allSettled([
        publishListing(cook, listing.id, 1),
        publishListing(cook, listing.id, 1),
      ]);

      expect(results.filter((r) => r.status === "fulfilled")).to.have.length(1);
      expect(
        (await ListingEntity.findOneByOrFail({ id: listing.id })).version,
      ).to.equal(2);
    });
  });

  describe("updateListing()", () => {
    it("should replace every field of a DRAFT and bump version", async () => {
      const listing = await createListing(cook, input(dish.id));

      const updated = await update(cook, listing.id, {
        version: 1,
        deliveryDate: "2026-12-19",
        orderDeadline: "2026-12-18T13:00",
        pickupWindowStart: "2026-12-19T10:00",
        pickupWindowEnd: "2026-12-19T16:00",
        price: 2750,
        maxPortion: 20,
        maxPortionsPerOrder: 5,
      });

      expect(updated).to.include({
        status: ListingStatus.DRAFT,
        price: "2750.000000",
        maxPortion: 20,
        maxPortionsPerOrder: 5,
        version: 2,
        timezone: "Africa/Lagos",
      });
      expect(updated.deliveryDate.toISOString()).to.equal(
        "2026-12-18T23:00:00.000Z",
      );
      expect(updated.orderDeadline.toISOString()).to.equal(
        "2026-12-18T12:00:00.000Z",
      );
      expect(updated.pickupWindowStart.toISOString()).to.equal(
        "2026-12-19T09:00:00.000Z",
      );
      expect(updated.pickupWindowEnd.toISOString()).to.equal(
        "2026-12-19T15:00:00.000Z",
      );
    });

    it("should refuse a stale version without changing the row", async () => {
      const listing = await createListing(cook, input(dish.id));
      await rejectsWith(
        update(cook, listing.id, { version: 2, maxPortion: 12 }),
        errors.COMMON_CONFLICT,
        409,
      );
      expect(
        (await ListingEntity.findOneByOrFail({ id: listing.id })).maxPortion,
      ).to.equal(10);
    });

    it("should report another cook's listing as not found", async () => {
      const listing = await createListing(cook, input(dish.id));
      const other = await makeCook("+2348000000002");
      await rejectsWith(
        update(other, listing.id, { version: 1, maxPortion: 12 }),
        errors.LISTING_NOT_FOUND,
        404,
      );
    });

    for (const status of [
      ListingStatus.OPEN,
      ListingStatus.SOLD_OUT,
      ListingStatus.CLOSED,
      ListingStatus.CANCELLED,
    ]) {
      it(`should refuse to edit a ${status} listing without changing the row`, async () => {
        const listing = await createListing(cook, input(dish.id));
        await setRow(listing.id, `status = '${status}'`);

        await rejectsWith(
          update(cook, listing.id, { version: 1, price: 9999 }),
          errors.LISTING_NOT_DRAFT,
          409,
        );
        expect((await getListing(cook, listing.id)).price).to.equal(
          "2500.000000",
        );
      });
    }

    it("should refuse moving a draft onto a date the dish already has a listing for", async () => {
      await createListing(cook, input(dish.id));
      const later = await createListing(
        cook,
        input(dish.id, {
          deliveryDate: "2026-12-20",
          pickupWindowStart: "2026-12-20T12:00",
          pickupWindowEnd: "2026-12-20T14:00",
        }),
      );

      await rejectsWith(
        update(cook, later.id, { version: 1 }),
        errors.LISTING_DUPLICATE,
        409,
      );
      expect(
        (await getListing(cook, later.id)).deliveryDate.toISOString(),
      ).to.equal("2026-12-19T23:00:00.000Z");
    });

    it("should allow moving a draft onto the date of a CANCELLED listing", async () => {
      const cancelled = await createListing(cook, input(dish.id));
      await setRow(cancelled.id, `status = 'CANCELLED'`);
      const later = await createListing(
        cook,
        input(dish.id, {
          deliveryDate: "2026-12-20",
          pickupWindowStart: "2026-12-20T12:00",
          pickupWindowEnd: "2026-12-20T14:00",
        }),
      );

      const moved = await update(cook, later.id, { version: 1 });

      expect(moved.deliveryDate.toISOString()).to.equal(
        "2026-12-17T23:00:00.000Z",
      );
    });

    for (const [label, overrides] of [
      [
        "a pickup window ending before it starts",
        { pickupWindowEnd: "2026-12-18T11:00" },
      ],
      [
        "maxPortionsPerOrder above maxPortion",
        { maxPortion: 2, maxPortionsPerOrder: 3 },
      ],
      [
        "an order deadline at the start of the delivery date",
        { orderDeadline: "2026-12-18T00:00" },
      ],
      ["an order deadline in the past", { orderDeadline: "2026-12-15T10:59" }],
    ] as const) {
      it(`should reject ${label} with 400 without changing the row`, async () => {
        const listing = await createListing(cook, input(dish.id));

        await expect(
          update(cook, listing.id, { version: 1, ...overrides }),
        ).to.be.rejected.and.eventually.include({ statusCode: 400 });
        expect((await getListing(cook, listing.id)).version).to.equal(1);
      });
    }

    it("should refuse the edit when the listing is published between read and write", async () => {
      const listing = await createListing(cook, input(dish.id));
      const draftSnapshot = await ListingEntity.findOneByOrFail({ id: listing.id });
      await publishListing(cook, listing.id, 1);
      await setRow(listing.id, `version = 1`);
      sinon
        .stub(ListingEntity, "findOneBy")
        .onFirstCall()
        .resolves(draftSnapshot)
        .callThrough();

      await rejectsWith(
        update(cook, listing.id, { version: 1, price: 9999 }),
        errors.COMMON_CONFLICT,
        409,
      );
      expect(await getListing(cook, listing.id)).to.include({
        status: ListingStatus.OPEN,
        price: "2500.000000",
      });
    });

    it("should let exactly one of two concurrent edits with the same version win", async () => {
      const listing = await createListing(cook, input(dish.id));

      const results = await Promise.allSettled([
        update(cook, listing.id, { version: 1, maxPortion: 11 }),
        update(cook, listing.id, { version: 1, maxPortion: 12 }),
      ]);

      const rejected = results.filter(
        (r) => r.status === "rejected",
      ) as PromiseRejectedResult[];
      expect(rejected).to.have.length(1);
      expect(rejected[0].reason.message).to.equal(
        errors.COMMON_CONFLICT.message,
      );
      const row = await ListingEntity.findOneByOrFail({ id: listing.id });
      expect(row.version).to.equal(2);
      expect([11, 12]).to.include(row.maxPortion);
    });

    it("should leave the row unchanged when the same edit is retried with the old version", async () => {
      const listing = await createListing(cook, input(dish.id));
      await update(cook, listing.id, { version: 1, maxPortion: 12 });

      await rejectsWith(
        update(cook, listing.id, { version: 1, maxPortion: 12 }),
        errors.COMMON_CONFLICT,
        409,
      );
      expect(await getListing(cook, listing.id)).to.include({
        maxPortion: 12,
        version: 2,
      });
    });
  });

  describe("getListings()", () => {
    it("should list own listings in the date range, ordered by date", async () => {
      const later = await createListing(
        cook,
        input(dish.id, {
          deliveryDate: "2026-12-20",
          pickupWindowStart: "2026-12-20T12:00",
          pickupWindowEnd: "2026-12-20T14:00",
        }),
      );
      const sooner = await createListing(cook, input(dish.id));
      const other = await makeCook("+2348000000002");
      await createListing(other, input((await makeDish(other)).id));

      const all = await getListings({ cookId: cook });
      expect(all.map((l) => l.id)).to.deep.equal([sooner.id, later.id]);
      expect(all.map((l) => l.timezone)).to.deep.equal([
        "Africa/Lagos",
        "Africa/Lagos",
      ]);

      const firstDay = await getListings({
        cookId: cook,
        startDate: "2026-12-18",
        endDate: "2026-12-18",
      });
      expect(firstDay.map((l) => l.id)).to.deep.equal([sooner.id]);
    });

    it("should refuse a reversed or over-long range", async () => {
      await expect(
        getListings({
          cookId: cook,
          startDate: "2026-12-20",
          endDate: "2026-12-18",
        }),
      ).to.be.rejected.and.eventually.include({ statusCode: 400 });
      await expect(
        getListings({
          cookId: cook,
          startDate: "2026-12-01",
          endDate: "2027-01-02",
        }),
      ).to.be.rejected.and.eventually.include({ statusCode: 400 });
    });

    it("should accept a range of exactly the maximum days", async () => {
      await getListings({
        cookId: cook,
        startDate: "2026-12-01",
        endDate: "2026-12-31",
      });
    });
  });
});
