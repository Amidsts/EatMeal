// import { MealEntity } from "models/meal/meal.entity";

export interface CartItem {
  mealId: string;
  cookId: string;
  quantity: number;
}

export enum OrderabilityStatus {
  ACCEPTED = "ACCEPTED", // meal has enough stock to fully cover the requested quantity
  PARTIAL = "PARTIAL", // meal has some stock, but less than requested
  REJECTED = "REJECTED", // meal has no stock left
}

// export interface VerifyOrderableResponse {
//   meal: MealEntity;
//   status: OrderabilityStatus;
//   reason?: string;
//   requestedQuantity: number;
//   availableQuantity: number;
// }
