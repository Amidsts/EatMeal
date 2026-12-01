import { RouteError } from "configs/errors";
import { getUser } from "controllers/auth/util_auth";
import { getProviderHandler } from "controllers/providers";
import { Nubans } from "models/nuban/nuban.entity";
import { NubanType } from "models/nuban/nuban.types";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { Provider } from "utils/types";

const logger = createLogger(ModuleType.Controller, "NUBAN");

export async function claimNuban(userId: string): Promise<Nubans> {
  const user = await getUser(userId);
  let nuban = await Nubans.getNuban({
    userId,
    type: NubanType.NUBAN,
  });
  if (nuban) {
    return nuban;
  }

  const { provider, handler } = await getProviderHandler();
  nuban = await handler.createNuban(user);

  logger.info("nuban claimed", { userId, provider });
  return nuban;
}

export async function getNuban({
  userId,
  provider,
}: {
  userId: string;
  provider: Provider;
}): Promise<Nubans> {
  const nuban = await Nubans.getNuban({
    userId,
    type: NubanType.NUBAN,
    provider,
  });
  if (!nuban) {
    throw new RouteError({ message: errors.NUBAN_NOT_FOUND }, 400);
  }

  return nuban;
}
