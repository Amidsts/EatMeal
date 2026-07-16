import { useMemo, useState } from "react";
import type { Meal } from "@/mock/types";
import { mockMeals } from "@/mock/meals";
import { CartDrawer, MealCard, MealDetail } from "@/components";
import { useCart } from "@/hooks";
import { Button } from "@/ui";
import { useGetMealsQuery } from "@/store/api";
import { useMockData } from "@/lib/config";

export function Home() {
  const { totalItems } = useCart();
  const [activeCategory, setActiveCategory] = useState<string>("All");
  const [selectedMeal, setSelectedMeal] = useState<Meal | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  const { data: apiMeals, refetch: refetchMeals } = useGetMealsQuery(undefined, {
    skip: useMockData,
  });
  const meals = useMockData ? mockMeals : apiMeals;

  const mealCategories = useMemo(
    () => [...new Set((meals ?? []).map((m) => m.category))],
    [meals],
  );
  const categories = ["All", ...mealCategories];

  const filtered =
    activeCategory === "All"
      ? (meals ?? [])
      : (meals ?? []).filter((m) => m.category === activeCategory);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-background border-b border-ring/20 px-4 py-4 flex items-center justify-between">
        <div>
          <p className="text-xs text-foreground/50">Good day 👋</p>
          <h1 className="text-lg font-bold text-foreground">
            What are you eating today?
          </h1>
        </div>
        <button
          className="relative w-10 h-10 rounded-full flex items-center justify-center border border-ring/20 cursor-pointer"
          onClick={() => setCartOpen(true)}
        >
          🛒
          {totalItems > 0 && (
            <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-primary text-white text-xs flex items-center justify-center font-bold">
              {totalItems}
            </span>
          )}
        </button>
      </header>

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
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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
      {cartOpen && <CartDrawer onClose={() => setCartOpen(false)} />}
    </div>
  );
}
