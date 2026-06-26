import { useState } from "react";
import { Button, Input, Text } from "@/ui";
import { authService } from "@/services";

export function SignIn() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setError(null);
    setLoading(true);
    try {
      const response = await authService.signIn({ email });
      console.log("Sign in success:", response);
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
          Welcome Back
        </Text>
        <Text className="mb-8 text-foreground">
          Sign in to your EatMeal account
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
            onClick={handleSubmit}
            disabled={loading || !email}
          >
            {loading ? "Signing in..." : "Sign In"}
          </Button>
        </div>
      </div>
    </main>
  );
}
