import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Input, Text } from "@/ui";
import { signInSchema } from "@/lib/schemas";

// import { authService } from "@/services";
// import { parseError } from "@/lib/errors";

export function SignIn() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    const result = signInSchema.safeParse({ email });
    if (!result.success) {
      setError(result.error.issues[0].message);
      return;
    }

    setError(null);
    setLoading(true);
    try {
      // await authService.signIn({ email });
      navigate("/otp");
    } catch (err) {
      // setError(parseError(err));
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
            disabled={loading}
          >
            {loading ? "Signing in..." : "Sign In"}
          </Button>
        </div>
      </div>
    </main>
  );
}
