import Redis from "ioredis";
// import { RESERVE_STOCK_SCRIPT } from "./luaScript";
import appConfig from "configs";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Config, "REDIS");

const { redisUrl } = appConfig;

export const redisClient = new Redis(redisUrl, {
  maxRetriesPerRequest: null,
});

redisClient.on("connect", () => {
  logger.info("Redis connected", {});
});

redisClient.on("error", (err) => {
  logger.error("Redis error:", { error: err });
});

// export async function reserveStock(
//   mealId: string,
//   maxOrders: number,
//   quantity: number,
// ): Promise<boolean> {
//   const key = `meal:${mealId}:reserved`;
//
//   const result = await redisClient.eval(
//     RESERVE_STOCK_SCRIPT,
//     1,
//     key,
//     maxOrders,
//     quantity,
//   );
//
//   return result === 1;
// }
//
// export async function releaseStock(
//   mealId: string,
//   quantity: number,
// ): Promise<void> {
//   const key = `meal:${mealId}:reserved`;
//   await redisClient.decrby(key, quantity);
// }
//
// export async function getReservedStock(mealId: string): Promise<number> {
//   const key = `meal:${mealId}:reserved`;
//   const reserved = await redisClient.get(key);
//   return reserved ? parseInt(reserved, 10) : 0;
// }

export async function getItemByKey(key: string): Promise<string | null> {
  return redisClient.get(key);
}

export async function addItem(
  key: string,
  value: string,
  ttlSeconds: number = 60 * 15,
): Promise<void> {
  if (ttlSeconds) {
    await redisClient.set(key, value, "EX", ttlSeconds);
  } else {
    await redisClient.set(key, value);
  }
}

export async function deleteItem(key: string): Promise<void> {
  await redisClient.del(key);
}

export async function decrementCount(
  key: string,
  quantity: number,
): Promise<void> {
  await redisClient.decrby(key, quantity);
}
