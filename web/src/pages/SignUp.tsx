import { useState } from "react";
import { Button, Text, Input } from "@/ui";

import { authService } from "@/services";

export function SignUp() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignup = async () => {
    setError(null);
    setLoading(true);
    try {
      const response = await authService.signUp({ email });
      console.log("Sign up success:", response);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex justify-center">
      <div className="w-full max-w-screen-md flex flex-col justify-center px-8 pb-16">
        <Text as="h1" className="mb-2">
          Create Account
        </Text>
        <Text className="mb-8 text-foreground">
          Sign up to get started with EatMeal
        </Text>

        <div className="flex flex-col gap-4">
          <Input
            id="email"
            type="email"
            label="Email"
            placeholder="Enter your email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={error ?? undefined}
          />

          <Button
            variant="default"
            className="w-full h-[61px] mt-4"
            onClick={handleSignup}
            disabled={loading || !email}
          >
            {loading ? "Signing up..." : "Sign Up"}
          </Button>
        </div>
      </div>
    </main>
  );
}
