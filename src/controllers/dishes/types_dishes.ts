import { DietaryTag } from "models/dishes/dishes.types";

export type DishInput = {
  name: string;
  description: string;
  portionDescription: string;
  defaultPrice: number;
  dietaryTags: DietaryTag[];
  allergens: string[];
};
