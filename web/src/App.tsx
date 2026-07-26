import { ArrowRight } from "lucide-react";
import { useNavigate, Link } from "react-router-dom";

import eatMealLogo from "./assets/images/EatMeal.png";
import { Button, Text } from "@/ui";

function App() {
  const navigate = useNavigate();
  return (
    <main className="h-screen overflow-hidden flex justify-center">
      <div className="w-full max-w-screen-md h-full flex flex-col justify-center px-8 py-6 shadow-md">
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-4">
          <img
            src={eatMealLogo}
            className="w-1/2 max-w-56 h-auto max-h-[35vh] object-contain"
            alt="eatmeal"
          />

          <Text as="h1" className="text-center">
            EatMeal
          </Text>
          <Text className="text-center">Good food, delivered fast!</Text>
        </div>

        <div className="flex flex-col flex-shrink-0">
          <Button
            variant="default"
            onClick={() => navigate("/signup")}
            size="lg"
          >
            Let&apos;s Get Started
          </Button>

          <Link
            to="/signin"
            className="flex justify-center gap-2 mt-4 no-underline"
          >
            <Text>I already have an account</Text>
            <ArrowRight size={24} color="var(--primary)" />
          </Link>
        </div>
      </div>
    </main>
  );
}

export default App;
