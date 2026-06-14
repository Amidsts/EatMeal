import { addItem as addItemToCache, getItemByKey as getItemFromCache, deleteItem } from "configs/redis";
import { redisKeys } from "configs/redis/keys";
import { CartItem } from "./carts_types";
import { CartEntity } from "models/cart/cart.entity";
import { CartItemEntity } from "models/cartItem/cart_item.entity";
import { AppDataSource } from "models/datasource";
import { In, Not } from "typeorm";

export async function getCustomerCartItems(customerId: string): Promise<CartItem[]> {
  const cartKey = redisKeys.cartKey(customerId);

  const cartItems = await getItemFromCache(cartKey);
  if (cartItems !== null) {
    return JSON.parse(cartItems) as CartItem[];
  }

  // Cache miss: rehydrate from Postgres
  const cart = await CartEntity.getCartWithItems(customerId);
  if (!cart || !cart.items.length) {
    return [];
  }

  const items: CartItem[] = cart.items.map((item) => ({
    mealId: item.mealId,
    cookId: item.cookId,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    availableDate: item.availableDate,
  }));

  await addItemToCache(cartKey, JSON.stringify(items), 60 * 15); //
  return items;
}

export async function addMealItemToCart({
  customerId,
  cartItems,
}: {
  customerId: string;
  cartItems: CartItem[];
}) {
  const cartKey = redisKeys.cartKey(customerId);

  // Postgres is the source of truth — write there first
  await syncCartToPostgres(customerId, cartItems);

  if (cartItems.length === 0) {
    await deleteItem(cartKey);
  } else {
    await addItemToCache(cartKey, JSON.stringify(cartItems));
  }
}

async function syncCartToPostgres(customerId: string, cartItems: CartItem[]) {
  await AppDataSource.transaction(async (manager) => {
    let cart = await manager.findOne(CartEntity, {
      where: { userId: customerId },
    });

    if (!cart) {
      // throw error or just return
      return
    }

    const mealIds = cartItems.map((item) => item.mealId);

    // Fetch rows that still belong to this cart
    const existingCartItems = await manager.find(CartItemEntity, {
      where: { mealId: In(mealIds) },
    });
    const newCartItems =  await manager.find(CartItemEntity, {
      where: { mealId: Not(In(mealIds)) },
    });

    if (newCartItems.length > 0) {
      //create new cart Item for each new mealId
      const toCreate = newCartItems.map((item) =>
        manager.create(CartItemEntity, {
          cartId: cart.id,
          mealId: item.mealId,
          cookId: item.cookId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          availableDate: item.availableDate,
        }),
      );
      await manager.save(toCreate);
    }

    //ensure existing cart items are updated with new quantity where the quantity has changed
    for (const existingItem of existingCartItems) {
      
    }
  });
}
