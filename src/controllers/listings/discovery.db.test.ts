import { expect } from "chai";
import sinon from "sinon";
import { redisClient } from "configs/redis";
import { ConfigKeys } from "controllers/config/configKeys";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { AddressEntity } from "models/address/address.entity";
import { AddressType } from "models/address/address.types";
import { DishEntity } from "models/dishes/dishes.entity";
import { DietaryTag } from "models/dishes/dishes.types";
import { ListingEntity } from "models/listings/listings.entity";
import { ListingStatus } from "models/listings/listings.types";
import { CookProfileEntity } from "models/cookProfile/cook_profile.entity";
import { UserEntity } from "models/users/users.entity";
import { stubConfigDefaults } from "test/helpers/stubs";
import { startOfDate } from "utils/dateTime";
import { errors } from "utils/errors";
import { discoverListings, getPublicListing } from "./discovery";

const NOW = new Date("2026-12-16T10:00:00.000Z");
const CUSTOMER_POINT = { latitude: 6.4474, longitude: 3.4747 };
const METRES_PER_DEGREE_LAT = 110_590;
const TZ = "Africa/Lagos";

let phoneSeq = 0;
async function makeUser(role: UserRole, status = UserStatus.ACTIVE) {
  phoneSeq += 1;
  const phone = `+23480000${String(phoneSeq).padStart(5, "0")}`;
  const { id } = await UserEntity.createUser({
    email: `${phoneSeq}@example.com`,
    firstName: "Ada",
    lastName: "Obi",
    phoneNumber: phone,
  });
  await UserEntity.update({ id }, { role, status });
  return id;
}

async function makeCook({
  northMetres = 1_000,
  state = "Lagos",
  country = "NG",
  status = UserStatus.ACTIVE,
  kitchenName = "Mama Put",
}: Partial<{
  northMetres: number;
  state: string;
  country: string;
  status: UserStatus;
  kitchenName: string;
}> = {}) {
  const cookId = await makeUser(UserRole.COOK, status);
  await AddressEntity.save({
    userId: cookId,
    type: AddressType.KITCHEN_ADDRESS,
    street: "1 Kitchen Road",
    city: "Lekki",
    state,
    country,
    latitude: CUSTOMER_POINT.latitude + northMetres / METRES_PER_DEGREE_LAT,
    longitude: CUSTOMER_POINT.longitude,
    formattedAddress: "1 Kitchen Road",
  });
  await CookProfileEntity.save({
    userId: cookId,
    kitchenName,
    kitchenPhotoUrls: [
      "https://cdn.example.com/k1.jpg",
      "https://cdn.example.com/k2.jpg",
    ],
  });
  return cookId;
}

async function makeListing(
  cookId: string,
  overrides: Partial<ListingEntity> & {
    tags?: DietaryTag[];
    date?: string;
  } = {},
) {
  const { tags = [], date = "2026-12-18", ...rest } = overrides;
  const dish = await Object.assign(new DishEntity(), {
    cookId,
    name: "Jollof rice",
    description: "Smoky party jollof",
    portionDescription: "1 plate",
    defaultPrice: "2500.000000",
    dietaryTags: tags,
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

describe("discovery controller", () => {
  let customerId: string;
  let config: ReturnType<typeof stubConfigDefaults>;
  let redisGet: sinon.SinonStub;
  let redisSet: sinon.SinonStub;

  const at = (
    options: { date?: string; cursor?: string | null; limit?: number } = {},
  ) =>
    discoverListings({
      customerId,
      date: "2026-12-18",
      limit: 20,
      ...options,
      cursor: options.cursor ?? undefined,
    });

  beforeEach(async () => {
    sinon.useFakeTimers({ now: NOW, toFake: ["Date"] });
    config = stubConfigDefaults();
    redisGet = sinon.stub(redisClient, "get").resolves(null);
    redisSet = sinon.stub(redisClient, "set").resolves("OK");
    customerId = await makeUser(UserRole.CUSTOMER);
    await AddressEntity.save({
      userId: customerId,
      type: AddressType.DELIVERY_ADDRESS,
      street: "12 Admiralty Way",
      city: "Lekki",
      state: "Lagos",
      country: "NG",
      ...CUSTOMER_POINT,
      formattedAddress: "12 Admiralty Way, Lekki",
    });
  });

  describe("discoverListings() scope", () => {
    it("should include a kitchen just inside the radius and exclude one just outside", async () => {
      const inside = await makeListing(await makeCook({ northMetres: 14_900 }));
      await makeListing(await makeCook({ northMetres: 15_100 }));

      const page = await at();

      expect(page.items.map((item) => item.id)).to.deep.equal([inside.id]);
      expect(page.items[0].distanceMeters).to.be.within(14_850, 14_950);
    });

    it("should shrink the radius to max delivery distance / road factor when that is smaller", async () => {
      config.number
        .withArgs(ConfigKeys.MAX_DELIVERY_DISTANCE_M)
        .resolves(13_000);
      const inside = await makeListing(await makeCook({ northMetres: 9_900 }));
      await makeListing(await makeCook({ northMetres: 10_100 }));

      expect((await at()).items.map((item) => item.id)).to.deep.equal([
        inside.id,
      ]);
    });

    it("should only show kitchens in the customer's state", async () => {
      const lagos = await makeListing(await makeCook({ state: "Lagos" }));
      await makeListing(await makeCook({ state: "Ogun", northMetres: 500 }));

      expect((await at()).items.map((item) => item.id)).to.deep.equal([
        lagos.id,
      ]);
    });

    it("should show future OPEN and SOLD_OUT, hide past-deadline OPEN, DRAFT, CANCELLED and suspended cooks", async () => {
      const cook = await makeCook();
      const open = await makeListing(cook);
      const soldOut = await makeListing(cook, {
        status: ListingStatus.SOLD_OUT,
        reservedPortions: 10,
      });
      await makeListing(cook, { orderDeadline: new Date(NOW.getTime() - 1) });
      await makeListing(cook, { status: ListingStatus.DRAFT });
      await makeListing(cook, { status: ListingStatus.CANCELLED });
      await makeListing(await makeCook({ status: UserStatus.SUSPENDED }));

      const ids = (await at()).items.map((item) => item.id);

      expect(ids).to.have.members([open.id, soldOut.id]);
      expect(ids).to.have.length(2);
    });

    it("should return a listing item with dish details, remaining portions, countdown and cook block", async () => {
      const cook = await makeCook({ kitchenName: "Iya Basira" });
      const listing = await makeListing(cook, { reservedPortions: 4 });

      const [item] = (await at()).items;

      expect(item).to.include({
        id: listing.id,
        remainingPortions: 6,
        price: "2500.000000",
        timezone: "Africa/Lagos",
        secondsToDeadline:
          (listing.orderDeadline.getTime() - NOW.getTime()) / 1000,
      });
      expect(item.dish.name).to.equal("Jollof rice");
      expect(item.pickup).to.deep.equal({ city: "Lekki", state: "Lagos" });
      expect(item.cook).to.deep.equal({
        id: cook,
        kitchenName: "Iya Basira",
        photo: "https://cdn.example.com/k1.jpg",
      });
      expect(item).to.not.have.property("reservedPortions");
    });
  });

  describe("discoverListings() date and count", () => {
    it("should default to today in the customer's timezone when no date is sent", async () => {
      const cook = await makeCook();
      const tonight = await makeListing(cook, {
        date: "2026-12-16",
        orderDeadline: new Date("2026-12-16T18:00:00.000Z"),
      });
      await makeListing(cook, { date: "2026-12-17" });

      const page = await discoverListings({ customerId, limit: 20 });

      expect(page.date).to.equal("2026-12-16");
      expect(page.count).to.equal(1);
      expect(page.items.map((i) => i.id)).to.deep.equal([tonight.id]);
    });

    it("should return only listings delivering on the given date", async () => {
      const cook = await makeCook();
      await makeListing(cook, { date: "2026-12-20" });
      const onDate = await makeListing(cook, { date: "2026-12-17" });

      const page = await at({ date: "2026-12-17" });

      expect(page.date).to.equal("2026-12-17");
      expect(page.items.map((i) => i.id)).to.deep.equal([onDate.id]);
    });

    it("should count every visible listing on the date, sold out included, on every page", async () => {
      const cook = await makeCook();
      await makeListing(cook);
      await makeListing(cook);
      await makeListing(cook, {
        status: ListingStatus.SOLD_OUT,
        reservedPortions: 10,
      });
      await makeListing(cook, { status: ListingStatus.DRAFT });

      const first = await at({ limit: 2 });
      const second = await at({ limit: 2, cursor: first.nextCursor });

      expect(first.count).to.equal(3);
      expect(first.items).to.have.length(2);
      expect(second.count).to.equal(3);
      expect(second.items).to.have.length(1);
    });

    it("should return nothing for a date beyond the delivery window", async () => {
      await makeListing(await makeCook(), { date: "2026-12-31" });

      expect(await at({ date: "2026-12-31" })).to.deep.equal({
        date: "2026-12-31",
        count: 0,
        items: [],
        nextCursor: null,
      });
    });

    it("should return nothing for a date in the past", async () => {
      expect(await at({ date: "2026-12-15" })).to.deep.equal({
        date: "2026-12-15",
        count: 0,
        items: [],
        nextCursor: null,
      });
    });
  });

  describe("discoverListings() paging", () => {
    it("should page by distance, then deadline, then id without overlap or gaps", async () => {
      const near = await makeCook({ northMetres: 1_000 });
      const far = await makeCook({ northMetres: 3_000 });
      const sameDeadline = new Date("2026-12-17T12:00:00.000Z");
      const created = [
        ...(await Promise.all(
          [1, 2, 3].map(() =>
            makeListing(near, { orderDeadline: sameDeadline }),
          ),
        )),
        await makeListing(near, {
          orderDeadline: new Date("2026-12-17T09:00:00.000Z"),
        }),
        await makeListing(far, {
          orderDeadline: new Date("2026-12-17T08:00:00.000Z"),
        }),
      ];

      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const page = await at({ limit: 2, cursor });
        seen.push(...page.items.map((i) => i.id));
        cursor = page.nextCursor;
        pages += 1;
      } while (cursor);

      const tied = created
        .slice(0, 3)
        .map((l) => l.id)
        .sort();
      expect(pages).to.equal(3);
      expect(seen).to.deep.equal([created[3].id, ...tied, created[4].id]);
    });

    it("should keep paging the date the cursor was issued for and reject a different date", async () => {
      const cook = await makeCook();
      await makeListing(cook, { date: "2026-12-17" });
      await makeListing(cook, {
        date: "2026-12-17",
        orderDeadline: new Date("2026-12-16T13:00:00.000Z"),
      });
      await makeListing(cook, { date: "2026-12-18" });

      const first = await at({ date: "2026-12-17", limit: 1 });
      const second = await discoverListings({
        customerId,
        limit: 1,
        cursor: first.nextCursor!,
      });

      expect(second.date).to.equal("2026-12-17");
      expect(second.nextCursor).to.equal(null);
      await expect(
        at({ date: "2026-12-18", limit: 1, cursor: first.nextCursor }),
      ).to.be.rejectedWith(errors.COMMON_INVALID_CURSOR.message);
    });

    for (const [label, cursor] of [
      ["garbage", "%%%"],
      [
        "missing fields",
        Buffer.from('{"date":"2026-12-18"}').toString("base64url"),
      ],
      [
        "a fractional distance",
        Buffer.from(
          JSON.stringify({
            date: "2026-12-18",
            distanceMeters: 1.5,
            deadline: NOW.toISOString(),
            id: "7f1d2c3b-4a5e-4f60-8a71-9b8c7d6e5f40",
          }),
        ).toString("base64url"),
      ],
      ["JSON null", Buffer.from("null").toString("base64url")],
    ] as const) {
      it(`should reject a cursor with ${label} with 400`, async () => {
        await expect(at({ cursor }))
          .to.be.rejectedWith(errors.COMMON_INVALID_CURSOR.message)
          .and.eventually.include({ statusCode: 400 });
      });
    }
  });

  describe("location", () => {
    it("should search from the customer's most recently added delivery address", async () => {
      const listing = await makeListing(await makeCook());
      await AddressEntity.update(
        { userId: customerId },
        { createdAt: new Date("2026-12-01T00:00:00.000Z") },
      );
      await AddressEntity.save({
        userId: customerId,
        type: AddressType.DELIVERY_ADDRESS,
        street: "far away",
        city: "Ikeja",
        state: "Lagos",
        country: "NG",
        latitude: CUSTOMER_POINT.latitude + 1,
        longitude: CUSTOMER_POINT.longitude,
        formattedAddress: "far away",
        createdAt: new Date("2026-12-10T00:00:00.000Z"),
      });

      expect((await at()).items).to.deep.equal([]);

      await AddressEntity.update(
        { userId: customerId, street: "12 Admiralty Way" },
        { createdAt: new Date("2026-12-15T00:00:00.000Z") },
      );
      expect((await at()).items.map((i) => i.id)).to.deep.equal([listing.id]);
    });

    it("should 404 a customer without a delivery address", async () => {
      await AddressEntity.delete({ userId: customerId });

      await expect(at())
        .to.be.rejectedWith(errors.ADDRESS_NOT_FOUND.message)
        .and.eventually.include({ statusCode: 404 });
    });

    it("should 422 a delivery address in a country with no market", async () => {
      await AddressEntity.update({ userId: customerId }, { country: "GH" });

      await expect(at())
        .to.be.rejectedWith(errors.ADDRESS_NOT_SUPPORTED.message)
        .and.eventually.include({ statusCode: 422 });
    });
  });

  describe("getPublicListing()", () => {
    it("should 404 a DRAFT and cache nothing", async () => {
      const draft = await makeListing(await makeCook(), {
        status: ListingStatus.DRAFT,
      });

      await expect(getPublicListing(draft.id))
        .to.be.rejectedWith(errors.LISTING_NOT_FOUND.message)
        .and.eventually.include({ statusCode: 404 });
      expect(redisSet.called).to.equal(false);
    });

    it("should read through the cache for 60 s and recompute the countdown on a hit", async () => {
      const listing = await makeListing(await makeCook());

      const fresh = await getPublicListing(listing.id);
      expect(redisSet.firstCall.args.slice(0, 1)).to.deep.equal([
        `listing:${listing.id}`,
      ]);
      expect(redisSet.firstCall.args.slice(2)).to.deep.equal(["EX", 60]);
      expect(fresh.remainingPortions).to.equal(10);
      expect(fresh.timezone).to.equal("Africa/Lagos");

      redisGet
        .withArgs(`listing:${listing.id}`)
        .resolves(redisSet.firstCall.args[1]);
      await ListingEntity.delete({ id: listing.id });
      sinon.clock.tick(30_000);

      const cached = await getPublicListing(listing.id);
      expect(cached.id).to.equal(listing.id);
      expect(cached.secondsToDeadline).to.equal(fresh.secondsToDeadline - 30);
    });

    it("should still answer from the database when Redis is down", async () => {
      const listing = await makeListing(await makeCook());
      redisGet.rejects(new Error("redis down"));
      redisSet.rejects(new Error("redis down"));

      expect((await getPublicListing(listing.id)).id).to.equal(listing.id);
    });
  });
});
