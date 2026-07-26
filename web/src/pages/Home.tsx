import { useMemo, useState } from "react";
import type { MealType } from "@/mock/types";
import { mockMeals } from "@/mock/meals";
import { MealCard, MealDetail } from "@/components";
import { Button } from "@/ui";
import { useGetMealsQuery } from "@/store/api";
import { useMockData } from "@/lib/config";

export function Home() {
  const [activeCategory, setActiveCategory] = useState<string>("All");
  const [selectedMeal, setSelectedMeal] = useState<MealType | null>(null);

  const { data: mealData, refetch: refetchMeals } = useGetMealsQuery(
    undefined,
    {
      skip: useMockData,
    },
  );
  const meals = useMockData ? mockMeals : mealData;

  const mealCategories = useMemo(
    () => (meals ?? []).map((m) => m.category),
    [meals],
  );
  const categories = ["All", ...mealCategories];

  const filtered = (
    activeCategory === "All"
      ? (meals ?? [])
      : (meals ?? []).filter((m) => m.category === activeCategory)
  ) as MealType[];

  return (
    <div className="min-h-screen bg-background max-w-screen-lg mx-auto">
      {/* Greeting */}
      <div className="px-4 py-4">
        <p className="text-xs text-foreground/50">Good day 👋</p>
        <h1 className="text-lg font-bold text-foreground">
          What are you eating today?
        </h1>
      </div>

      {/* Category tabs */}
      <div className="flex gap-2 px-4 py-4 overflow-x-auto scrollbar-none">
        {categories.map((cat) => (
          <Button
            key={cat}
            variant="category"
            size="sm"
            data-active={activeCategory === cat}
            onClick={() => setActiveCategory(cat)}
            className="flex-shrink-0 rounded-full transition-colors"
          >
            {cat}
          </Button>
        ))}
      </div>

      {/* Meal grid */}
      <div className="px-4 pb-8">
        <p className="text-xs text-foreground/40 mb-3">
          {filtered.length} meal{filtered.length !== 1 ? "s" : ""} available
        </p>
        {filtered.length === 0 ? (
          <button
            className="text-xs text-primary underline cursor-pointer"
            onClick={() => refetchMeals()}
          >
            Retry
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {filtered.map((meal) => (
              <MealCard
                key={meal.id}
                meal={meal}
                onClick={() => setSelectedMeal(meal)}
              />
            ))}
          </div>
        )}
      </div>

      {selectedMeal && (
        <MealDetail meal={selectedMeal} onClose={() => setSelectedMeal(null)} />
      )}
    </div>
  );
}
