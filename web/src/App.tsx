import { ArrowRight } from "lucide-react";
import { useNavigate, Link } from "react-router-dom";

import eatMealLogo from "./assets/images/EatMeal.png";
import { Button, Text } from "@/ui";

function App() {
  const navigate = useNavigate();
  return (
    <main className="min-h-screen flex justify-center">
      <div className="w-full max-w-screen-md flex flex-col justify-end px-8 pb-16 shadow-md">
        <div className="flex justify-center flex-col mb-40">
          <div className="flex justify-center">
            <img
              src={eatMealLogo}
              className="w-72 h-72 object-cover"
              alt="eatmeal"
            />
          </div>

          <Text as="h1" className="text-center mb-4">
            EatMeal
          </Text>
          <Text className="text-center">Good food, delivered fast!</Text>
        </div>

        <div className="flex flex-col">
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
