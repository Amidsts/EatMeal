import { UserEntity } from "models/users/users.entity";
// import { MealEntity } from "models/meal/meal.entity";
import { ReviewEntity } from "models/reviews/review.entity";
import { CookProfileEntity } from "models/cookProfile/cook_profile.entity";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { AddressEntity } from "models/address/address.entity";
import { AddressType } from "models/address/address.types";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { phoneNumberSchema } from "routes/validations/phone";
// import { QuantityUnit } from "models/meal/types_meal_entity";
import { Currency } from "utils/types";
import createLogger, { ModuleType } from "utils/logger";
import { toMoney } from "utils/money";
import { Country } from "utils/types";

const logger = createLogger(ModuleType.Job, "SeedCooks");

const tomorrow = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d;
};

const deadline = () => {
  const d = new Date();
  d.setHours(d.getHours() + 18);
  return d;
};

const COOK_SEEDS = [
  {
    email: "amaka.okonkwo@eatmeal.dev",
    fullName: "Amaka Okonkwo",
    bio: "Lagos-based home cook. Specialises in authentic Igbo soups and rice dishes passed down through three generations.",
    avatar: "https://randomuser.me/api/portraits/women/44.jpg",
    phoneNumber: "08012345678",
    phoneNumberCountryCode: "+234",
    location: {
      latitude: 6.601838,
      longitude: 3.3514863,
      city: "Ikeja",
      state: "Lagos",
      country: Country.NG as const,
    },
//     meals: [
//       {
//         mealName: "Ofe Onugbu (Bitter Leaf Soup)",
//         category: "Soups & Stews",
//         price: 3500,
//         description:
//           "Rich bitter leaf soup cooked with assorted meat, stockfish, and ede oji.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 20,
//         imageUrl:
//           "https://images.unsplash.com/photo-1547592180-85f173990554?w=400&q=80",
//       },
//       {
//         mealName: "Ofe Akwu (Palm Nut Soup)",
//         category: "Soups & Stews",
//         price: 3200,
//         description:
//           "Thick palm nut soup with assorted proteins and fresh vegetables.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 15,
//         imageUrl:
//           "https://images.unsplash.com/photo-1604152135912-04a022e23696?w=400&q=80",
//       },
//       {
//         mealName: "Jollof Rice & Chicken",
//         category: "Rice & Swallow",
//         price: 2800,
//         description:
//           "Party-style smoky jollof rice served with a full chicken leg and fried plantain.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 30,
//         imageUrl:
//           "https://images.unsplash.com/photo-1596797038530-2c107229654b?w=400&q=80",
//       },
//       {
//         mealName: "Eba & Egusi Soup",
//         category: "Rice & Swallow",
//         price: 2500,
//         description:
//           "Smooth eba paired with thick egusi soup loaded with uziza leaves and stockfish.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 25,
//         imageUrl:
//           "https://images.unsplash.com/photo-1565299585323-38d6b0865b47?w=400&q=80",
//       },
//       {
//         mealName: "Puff Puff",
//         category: "Snacks & Sides",
//         price: 800,
//         description:
//           "Soft, pillowy Nigerian puff puff. Perfect snack — lightly sweetened and golden fried.",
//         quantityValue: 6,
//         quantityUnit: QuantityUnit.PIECES,
//         maxOrders: 50,
//         imageUrl:
//           "https://images.unsplash.com/photo-1558961363-fa8fdf82db35?w=400&q=80",
//       },
//       {
//         mealName: "Chin Chin",
//         category: "Snacks & Sides",
//         price: 1200,
//         description:
//           "Crunchy fried chin chin in a resealable pack. Lightly sweetened with coconut flavor.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 40,
//         imageUrl:
//           "https://images.unsplash.com/photo-1590301157890-4810ed352733?w=400&q=80",
//       },
//       {
//         mealName: "Suya Beef Skewers",
//         category: "Grills & BBQ",
//         price: 2000,
//         description:
//           "Grilled beef suya on skewers, marinated in spiced groundnut paste. Served with sliced onions.",
//         quantityValue: 4,
//         quantityUnit: QuantityUnit.PIECES,
//         maxOrders: 20,
//         imageUrl:
//           "https://images.unsplash.com/photo-1529193591184-b1d58069ecdd?w=400&q=80",
//       },
//       {
//         mealName: "Peppered Gizzard",
//         category: "Grills & BBQ",
//         price: 2200,
//         description:
//           "Tender chicken gizzard tossed in a spicy pepper sauce and grilled to perfection.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 18,
//         imageUrl:
//           "https://images.unsplash.com/photo-1601050690597-df0568f70950?w=400&q=80",
//       },
//       {
//         mealName: "Coconut Rice",
//         category: "Rice & Swallow",
//         price: 2600,
//         description:
//           "Fragrant rice cooked in coconut milk, served with grilled chicken and coleslaw.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 22,
//         imageUrl:
//           "https://images.unsplash.com/photo-1512058564366-18510be2db19?w=400&q=80",
//       },
//       {
//         mealName: "Akara (Bean Cakes)",
//         category: "Snacks & Sides",
//         price: 900,
//         description:
//           "Crispy on the outside, fluffy inside. Made fresh each morning with peeled black-eyed peas.",
//         quantityValue: 5,
//         quantityUnit: QuantityUnit.PIECES,
//         maxOrders: 60,
//         imageUrl:
//           "https://images.unsplash.com/photo-1543826173-70651703c5a4?w=400&q=80",
//       },
//     ],
    reviews: [
      {
        rating: 5,
        comment:
          "Amaka's bitter leaf soup is the best I've had outside my grandmother's kitchen. Will order again!",
      },
      {
        rating: 4,
        comment:
          "Jollof rice was very smoky and flavourful. Delivery was on time too.",
      },
      {
        rating: 5,
        comment:
          "The puff puff was perfect — soft and not too oily. My kids loved it.",
      },
    ],
  },
  {
    email: "emeka.nwachukwu@eatmeal.dev",
    fullName: "Emeka Nwachukwu",
    bio: "Trained grill master from Port Harcourt. Known for his signature suya marinade and peppered snails.",
    avatar: "https://randomuser.me/api/portraits/men/32.jpg",
    phoneNumber: "08023456789",
    phoneNumberCountryCode: "+234",
    location: {
      latitude: 4.8472226,
      longitude: 6.974604,
      city: "Port Harcourt",
      state: "Rivers",
      country: Country.NG as const,
    },
//     meals: [
//       {
//         mealName: "Peppered Snail",
//         category: "Grills & BBQ",
//         price: 4500,
//         description:
//           "Slow-cooked snails in a rich peppered tomato and onion stew. A Port Harcourt delicacy.",
//         quantityValue: 6,
//         quantityUnit: QuantityUnit.PIECES,
//         maxOrders: 10,
//         imageUrl:
//           "https://images.unsplash.com/photo-1611575619124-d643d0558a4c?w=400&q=80",
//       },
//       {
//         mealName: "Goat Meat Barbeque",
//         category: "Grills & BBQ",
//         price: 3800,
//         description:
//           "Marinated goat meat grilled over open flame. Served with spicy pepper dip.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 15,
//         imageUrl:
//           "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=400&q=80",
//       },
//       {
//         mealName: "Native Soup (Ofe Nsala)",
//         category: "Soups & Stews",
//         price: 3500,
//         description:
//           "White soup made with catfish, utazi leaves, and okoho. Light yet deeply flavoured.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 12,
//         imageUrl:
//           "https://images.unsplash.com/photo-1547592180-85f173990554?w=400&q=80",
//       },
//       {
//         mealName: "Banga Soup & Starch",
//         category: "Soups & Stews",
//         price: 3200,
//         description:
//           "Delta-style palm nut soup served with smooth starch. Full of aroma and flavour.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 14,
//         imageUrl:
//           "https://images.unsplash.com/photo-1604152135912-04a022e23696?w=400&q=80",
//       },
//       {
//         mealName: "Fried Plantain (Dodo)",
//         category: "Snacks & Sides",
//         price: 700,
//         description:
//           "Ripe plantain sliced and fried golden. Sweet and crisp on the edges.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 40,
//         imageUrl:
//           "https://images.unsplash.com/photo-1587411768638-ec71f8e33b78?w=400&q=80",
//       },
//       {
//         mealName: "Ofada Rice & Ayamase",
//         category: "Rice & Swallow",
//         price: 3000,
//         description:
//           "Local ofada rice served with green pepper ofada stew and assorted meats.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 20,
//         imageUrl:
//           "https://images.unsplash.com/photo-1596797038530-2c107229654b?w=400&q=80",
//       },
//       {
//         mealName: "Grilled Catfish",
//         category: "Grills & BBQ",
//         price: 5000,
//         description:
//           "Whole catfish marinated in suya spice and grilled to order. Served with pepper sauce.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PIECES,
//         maxOrders: 8,
//         imageUrl:
//           "https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?w=400&q=80",
//       },
//       {
//         mealName: "Moi Moi",
//         category: "Snacks & Sides",
//         price: 1000,
//         description:
//           "Steamed bean pudding with boiled egg and fish inside. Soft and savoury.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PIECES,
//         maxOrders: 30,
//         imageUrl:
//           "https://images.unsplash.com/photo-1543826173-70651703c5a4?w=400&q=80",
//       },
//       {
//         mealName: "Tuwo Shinkafa & Miyan Kuka",
//         category: "Rice & Swallow",
//         price: 2400,
//         description:
//           "Northern-style soft rice pudding paired with baobab leaf soup and assorted meats.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 16,
//         imageUrl:
//           "https://images.unsplash.com/photo-1565299585323-38d6b0865b47?w=400&q=80",
//       },
//       {
//         mealName: "Asun (Peppered Goat Meat)",
//         category: "Grills & BBQ",
//         price: 3500,
//         description:
//           "Smoky roasted goat meat chopped and tossed in a hot pepper and onion sauce.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 12,
//         imageUrl:
//           "https://images.unsplash.com/photo-1601050690597-df0568f70950?w=400&q=80",
//       },
//     ],
    reviews: [
      {
        rating: 5,
        comment:
          "The peppered snail is absolutely unreal. Rich, thick sauce — restaurant quality.",
      },
      {
        rating: 5,
        comment:
          "Grilled catfish was fresh and perfectly spiced. Will order every week!",
      },
      {
        rating: 4,
        comment:
          "Banga soup tasted just like home. The starch was smooth and not too thick.",
      },
    ],
  },
  {
    email: "fatima.abdullahi@eatmeal.dev",
    fullName: "Fatima Abdullahi",
    bio: "Abuja home cook with a passion for Northern Nigerian cuisine and healthy meal prep. Everything is made fresh daily.",
    avatar: "https://randomuser.me/api/portraits/women/68.jpg",
    phoneNumber: "08034567890",
    phoneNumberCountryCode: "+234",
    location: {
      latitude: 9.0562646,
      longitude: 7.4985259,
      city: "Abuja",
      state: "Federal Capital Territory",
      country: Country.NG as const,
    },
//     meals: [
//       {
//         mealName: "Tuwon Masara & Miyan Taushe",
//         category: "Rice & Swallow",
//         price: 2200,
//         description:
//           "Corn swallow paired with a rich pumpkin soup cooked with groundnuts and chicken.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 20,
//         imageUrl:
//           "https://images.unsplash.com/photo-1565299585323-38d6b0865b47?w=400&q=80",
//       },
//       {
//         mealName: "Kilishi (Spiced Beef Jerky)",
//         category: "Snacks & Sides",
//         price: 3000,
//         description:
//           "Thinly sliced sun-dried beef coated in groundnut and spice paste. Smoky and addictive.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 25,
//         imageUrl:
//           "https://images.unsplash.com/photo-1529193591184-b1d58069ecdd?w=400&q=80",
//       },
//       {
//         mealName: "Jollof Spaghetti",
//         category: "Rice & Swallow",
//         price: 2500,
//         description:
//           "Nigerian-style jollof spaghetti with chicken, vegetables, and a smoky tomato base.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 30,
//         imageUrl:
//           "https://images.unsplash.com/photo-1563379926898-05f4575a45d8?w=400&q=80",
//       },
//       {
//         mealName: "Miyan Kuka & Tuwon Shinkafa",
//         category: "Soups & Stews",
//         price: 2000,
//         description:
//           "Baobab leaf soup served with soft rice pudding. Light, earthy, and nourishing.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 18,
//         imageUrl:
//           "https://images.unsplash.com/photo-1547592180-85f173990554?w=400&q=80",
//       },
//       {
//         mealName: "Dambu Nama (Shredded Beef)",
//         category: "Grills & BBQ",
//         price: 2800,
//         description:
//           "Spiced shredded beef dry-fried with onions, chili, and groundnut oil. Northern classic.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 15,
//         imageUrl:
//           "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=400&q=80",
//       },
//       {
//         mealName: "Masa (Rice Cake)",
//         category: "Snacks & Sides",
//         price: 800,
//         description:
//           "Soft fermented rice cakes, slightly crispy on the outside. Served with miyan taushe.",
//         quantityValue: 6,
//         quantityUnit: QuantityUnit.PIECES,
//         maxOrders: 40,
//         imageUrl:
//           "https://images.unsplash.com/photo-1558961363-fa8fdf82db35?w=400&q=80",
//       },
//       {
//         mealName: "Fried Rice & Coleslaw",
//         category: "Rice & Swallow",
//         price: 2700,
//         description:
//           "Golden fried rice packed with mixed vegetables, shrimp, and chicken liver. Party style.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 25,
//         imageUrl:
//           "https://images.unsplash.com/photo-1512058564366-18510be2db19?w=400&q=80",
//       },
//       {
//         mealName: "Pepper Soup (Goat Meat)",
//         category: "Soups & Stews",
//         price: 3500,
//         description:
//           "Spicy, aromatic goat meat pepper soup. Perfect for any time of day.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 12,
//         imageUrl:
//           "https://images.unsplash.com/photo-1604152135912-04a022e23696?w=400&q=80",
//       },
//       {
//         mealName: "Balangu (Grilled Ram)",
//         category: "Grills & BBQ",
//         price: 4000,
//         description:
//           "Grilled ram meat slow-cooked until tender, seasoned with Northern spices.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.PACKS,
//         maxOrders: 10,
//         imageUrl:
//           "https://images.unsplash.com/photo-1601050690597-df0568f70950?w=400&q=80",
//       },
//       {
//         mealName: "Fura da Nono",
//         category: "Snacks & Sides",
//         price: 600,
//         description:
//           "Chilled fermented milk mixed with millet balls. Refreshing and naturally probiotic.",
//         quantityValue: 1,
//         quantityUnit: QuantityUnit.LITRE,
//         maxOrders: 30,
//         imageUrl:
//           "https://images.unsplash.com/photo-1590301157890-4810ed352733?w=400&q=80",
//       },
//     ],
    reviews: [
      {
        rating: 5,
        comment:
          "Fatima's kilishi is the real deal — better than what you get at the market.",
      },
      {
        rating: 4,
        comment:
          "Tuwon masara was very filling and the soup was fragrant. Great value.",
      },
      {
        rating: 5,
        comment:
          "The pepper soup warmed my soul. Will definitely order again next week.",
      },
    ],
  },
];

function toE164(phoneNumber: string): string {
  const { value, error } = phoneNumberSchema.validate(phoneNumber);
  if (error) throw new Error(`invalid seed phone ${phoneNumber}`);
  return value;
}

export async function seedCooks() {
  const existingCooks = await UserEntity.count({
    where: { role: UserRole.COOK },
  });
  if (existingCooks > 0) return;

  logger.info("No cooks found — seeding mock cook data...", {});
  const now = new Date();

  // Create a seed reviewer user once — all cook reviews are left by this user
  let reviewer = await UserEntity.findOneBy({ email: "reviewer@eatmeal.dev" });
  if (!reviewer) {
    reviewer = await UserEntity.createUser({
      email: "reviewer@eatmeal.dev",
      firstName: "Seed",
      lastName: "Reviewer",
      phoneNumber: toE164("08000000001"),
      role: UserRole.CUSTOMER,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: now,
      activatedAt: now,
    });
  }

  for (const seed of COOK_SEEDS) {
    const [firstName, ...rest] = seed.fullName.split(" ");
    const user = await UserEntity.createUser({
      email: seed.email,
      firstName,
      lastName: rest.join(" "),
      phoneNumber: toE164(seed.phoneNumber),
      role: UserRole.COOK,
      status: UserStatus.ACTIVE,
      emailVerifiedAt: now,
      activatedAt: now,
    });

    await AddressEntity.getRepository().save({
      userId: user.id,
      type: AddressType.KITCHEN_ADDRESS,
      street: seed.location.city,
      city: seed.location.city,
      state: seed.location.state,
      country: "NG",
      latitude: seed.location.latitude,
      longitude: seed.location.longitude,
      formattedAddress: `${seed.location.city}, ${seed.location.state}, Nigeria`,
    });
    await CookProfileEntity.insert({
      userId: user.id,
      kitchenName: `${firstName}'s Kitchen`,
      bio: seed.bio,
    });
    await AccountBalanceEntity.createUserAccountBalance({
      userId: user.id,
      currency: Currency.NGN,
    });

//     for (const meal of seed.meals) {
//       await MealEntity.createMeal({
//         cookId: user.id,
//         mealName: meal.mealName,
//         description: meal.description,
//         category: meal.category,
//         price: toMoney(meal.price),
//         currency: Currency.NGN,
//         quantityValue: meal.quantityValue,
//         quantityUnit: meal.quantityUnit,
//         maxOrders: meal.maxOrders,
//         remainingOrders: meal.maxOrders,
//         imageUrl: meal.imageUrl,
//         pickupAddress: `${seed.location.city}, ${seed.location.state}`,
//       });
//     }

    for (const review of seed.reviews) {
      await ReviewEntity.createReview({
        userId: reviewer.id,
        cookId: user.id,
        rating: review.rating,
        comment: review.comment,
      });
    }

    logger.info(`Seeded cook: ${seed.fullName}`, {});
  }

  logger.info("Cook seeding complete.", {});
}
