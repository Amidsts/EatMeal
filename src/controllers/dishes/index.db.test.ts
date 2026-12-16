import { expect } from "chai";
import { UserRole } from "controllers/users/types_users";
import { DishEntity } from "models/dishes/dishes.entity";
import { DietaryTag, DishStatus } from "models/dishes/dishes.types";
import { ListingEntity } from "models/listings/listings.entity";
import { ListingStatus } from "models/listings/listings.types";
import { UserEntity } from "models/users/users.entity";
import { AppDataSource } from "models/datasource";
import { errors } from "utils/errors";
import { getCookDish, listCookDishes, updateDish } from ".";

async function makeCook(phone: string) {
  const cook = await UserEntity.createUser({
    email: `${phone}@example.com`,
    firstName: "Ada",
    lastName: "Obi",
    phoneNumber: phone,
  });
  await UserEntity.update({ id: cook.id }, { role: UserRole.COOK });
  return cook.id;
}

function makeDish(cookId: string, overrides: Partial<DishEntity> = {}) {
  return Object.assign(new DishEntity(), {
    cookId,
    name: "Jollof rice",
    description: "Smoky party jollof",
    portionDescription: "1 plate",
    defaultPrice: "2500.000000",
    ...overrides,
  }).save();
}

describe("dishes table and controller", () => {
  let cookA: string;
  let cookB: string;

  beforeEach(async () => {
    cookA = await makeCook("+2348000000001");
    cookB = await makeCook("+2348000000002");
  });

  it("should apply column defaults: NGN, ACTIVE, empty tag and allergen arrays", async () => {
    const dish = await makeDish(cookA);
    const row = await DishEntity.findOneByOrFail({ id: dish.id });

    expect(row).to.include({ currency: "NGN", status: DishStatus.ACTIVE });
    expect(row.dietaryTags).to.deep.equal([]);
    expect(row.allergens).to.deep.equal([]);
  });

  for (const price of ["0", "-1"]) {
    it(`should reject default_price ${price} at the database (CHECK)`, async () => {
      await expect(makeDish(cookA, { defaultPrice: price })).to.be.rejectedWith(
        /CHK_dishes_default_price_positive/,
      );
    });
  }

  it("should update an owned ACTIVE dish and return the stored row", async () => {
    const dish = await makeDish(cookA);

    const updated = await updateDish(cookA, dish.id, {
      defaultPrice: 3000.25,
      dietaryTags: [DietaryTag.VEGAN, DietaryTag.SPICY],
    });

    expect(updated.defaultPrice).to.equal("3000.250000");
    expect(updated.dietaryTags).to.deep.equal([DietaryTag.VEGAN, DietaryTag.SPICY]);
    expect(updated.name).to.equal("Jollof rice");
  });

  it("should report another cook's dish as not found and leave it unchanged", async () => {
    const dish = await makeDish(cookA);

    await expect(updateDish(cookB, dish.id, { name: "Stolen" }))
      .to.be.rejectedWith(errors.DISH_NOT_FOUND.message)
      .and.eventually.include({ statusCode: 404 });
    await expect(getCookDish(cookB, dish.id)).to.be.rejectedWith(
      errors.DISH_NOT_FOUND.message,
    );
    expect((await DishEntity.findOneByOrFail({ id: dish.id })).name).to.equal("Jollof rice");
  });

  it("should refuse to edit an archived dish and leave it unchanged", async () => {
    const dish = await makeDish(cookA, {
      status: DishStatus.ARCHIVED,
      archivedAt: new Date(),
    });

    await expect(updateDish(cookA, dish.id, { name: "Revived" }))
      .to.be.rejectedWith(errors.DISH_ARCHIVED.message)
      .and.eventually.include({ statusCode: 409 });
    expect((await DishEntity.findOneByOrFail({ id: dish.id })).name).to.equal("Jollof rice");
  });

  describe("updateDish() with listings", () => {
    let day = 0;
    function makeListing(dish: DishEntity, status: ListingStatus, reservedPortions: number) {
      day += 1;
      const date = `2026-12-${String(10 + day).padStart(2, "0")}`;
      return ListingEntity.save({
        dishId: dish.id,
        cookId: dish.cookId,
        deliveryDate: new Date(`${date}T00:00:00.000Z`),
        orderDeadline: new Date(`${date}T00:00:00.000Z`),
        pickupWindowStart: new Date(`${date}T11:00:00.000Z`),
        pickupWindowEnd: new Date(`${date}T13:00:00.000Z`),
        price: "2500.000000",
        maxPortion: 10,
        reservedPortions,
        maxPortionsPerOrder: 3,
        status,
      });
    }

    for (const status of [ListingStatus.OPEN, ListingStatus.SOLD_OUT, ListingStatus.CLOSED]) {
      it(`should refuse an edit while a ${status} listing has orders, and leave the dish unchanged`, async () => {
        const dish = await makeDish(cookA);
        await makeListing(dish, status, 2);

        await expect(updateDish(cookA, dish.id, { name: "Renamed" }))
          .to.be.rejectedWith(errors.DISH_HAS_ACTIVE_ORDERS.message)
          .and.eventually.include({ statusCode: 409 });
        expect((await DishEntity.findOneByOrFail({ id: dish.id })).name).to.equal("Jollof rice");
      });
    }

    it("should allow an edit when listings have no orders, or their orders are finished", async () => {
      const dish = await makeDish(cookA);
      await makeListing(dish, ListingStatus.DRAFT, 0);
      await makeListing(dish, ListingStatus.OPEN, 0);
      await makeListing(dish, ListingStatus.COMPLETED, 4);
      await makeListing(dish, ListingStatus.CANCELLED, 4);

      const updated = await updateDish(cookA, dish.id, { name: "Renamed" });

      expect(updated.name).to.equal("Renamed");
    });

    it("should only be locked by this dish's own listings", async () => {
      const locked = await makeDish(cookA);
      const free = await makeDish(cookA, { name: "Egusi" });
      await makeListing(locked, ListingStatus.OPEN, 1);

      const updated = await updateDish(cookA, free.id, { name: "Egusi soup" });

      expect(updated.name).to.equal("Egusi soup");
    });
  });

  it("should reject a dish whose cook does not exist (FK)", async () => {
    await expect(makeDish("no-such-user")).to.be.rejectedWith(/foreign key/);
  });

  describe("listCookDishes() keyset pagination", () => {
    async function pageThrough(cookId: string, limit: number) {
      const seen: string[] = [];
      let cursor: string | undefined;
      let pages = 0;
      do {
        const page = await listCookDishes({ cookId, cursor, limit });
        seen.push(...page.items.map((dish) => dish.id));
        cursor = page.nextCursor ?? undefined;
        pages += 1;
      } while (cursor);
      return { seen, pages };
    }

    it("should return every dish once, newest first, across pages", async () => {
      const created: string[] = [];
      for (let i = 0; i < 5; i += 1) {
        created.push((await makeDish(cookA, { name: `Dish ${i}` })).id);
      }
      await makeDish(cookB);

      const { seen, pages } = await pageThrough(cookA, 2);

      expect(pages).to.equal(3);
      expect(seen).to.deep.equal([...created].reverse());
    });

    it("should neither skip nor repeat dishes created in the same millisecond", async () => {
      const sameInstant = new Date("2026-12-01T10:00:00.123Z");
      for (let i = 0; i < 5; i += 1) await makeDish(cookA, { name: `Dish ${i}` });
      await DishEntity.update({ cookId: cookA }, { createdAt: sameInstant });

      const { seen } = await pageThrough(cookA, 2);

      const expected = (await DishEntity.findBy({ cookId: cookA }))
        .map((dish) => dish.id)
        .sort()
        .reverse();
      expect(seen).to.deep.equal(expected);
    });

    it("should keep sub-millisecond ordering stable by storing ms precision", async () => {
      await AppDataSource.query(
        `INSERT INTO dishes (cook_id, name, description, portion_description, default_price, created_at)
         VALUES ($1, 'a', 'a', 'a', 1, '2026-12-01T10:00:00.123456Z')`,
        [cookA],
      );
      const [row] = await AppDataSource.query(
        `SELECT to_char(created_at AT TIME ZONE 'UTC', 'US') AS us FROM dishes`,
      );
      expect(row.us).to.equal("123000");
    });

    it("should return nextCursor null when the page is the last one", async () => {
      await makeDish(cookA);
      await makeDish(cookA);

      const page = await listCookDishes({ cookId: cookA, limit: 2 });

      expect(page.items).to.have.length(2);
      expect(page.nextCursor).to.equal(null);
    });

    it("should not leak another cook's dishes through a cursor", async () => {
      await makeDish(cookA);
      const dishB = await makeDish(cookB);
      const cursor = Buffer.from(
        JSON.stringify({ createdAt: new Date(Date.now() + 60_000).toISOString(), id: dishB.id }),
      ).toString("base64url");

      const page = await listCookDishes({ cookId: cookA, cursor, limit: 10 });

      expect(page.items.every((dish) => dish.cookId === cookA)).to.equal(true);
    });

    for (const [label, cursor] of [
      ["not base64 JSON", "%%%"],
      ["JSON without an id", Buffer.from('{"createdAt":"2026-01-01T00:00:00Z"}').toString("base64url")],
      ["a bad date", Buffer.from('{"createdAt":"nope","id":"7f1d2c3b-4a5e-4f60-8a71-9b8c7d6e5f40"}').toString("base64url")],
      ["a non-uuid id", Buffer.from('{"createdAt":"2026-01-01T00:00:00Z","id":"x"}').toString("base64url")],
      ["JSON null", Buffer.from("null").toString("base64url")],
    ] as const) {
      it(`should reject a cursor that is ${label} with 400 COMMON_INVALID_CURSOR`, async () => {
        await expect(listCookDishes({ cookId: cookA, cursor, limit: 10 }))
          .to.be.rejectedWith(errors.COMMON_INVALID_CURSOR.message)
          .and.eventually.include({ statusCode: 400 });
      });
    }
  });
});
