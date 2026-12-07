import Joi from "joi";

export const addFavouriteCookSchema = Joi.object({
  cookId: Joi.string().required(),
});

export const removeFavouriteCookSchema = Joi.object({
  cookId: Joi.string().required(),
});

export const kitchenSchema = Joi.object({
  kitchenName: Joi.string().trim().min(2).max(120),
  kitchenPhotoUrls: Joi.array()
    .items(Joi.string().trim().uri({ scheme: ["https"] }).max(2048))
    .max(6)
    .unique(),
}).min(1);

// import Joi from "joi";

// export const cookOrderIdParamSchema = Joi.object({
//   orderId: Joi.string().uuid().required(),
// });
