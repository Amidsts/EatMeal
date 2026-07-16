import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate } from "react-router-dom";
import { Button, Input, Text } from "@/ui";
import { signInSchema, type SignInInput } from "@/lib/schemas";
import { useSignInMutation, mockSignInResponse } from "@/store/api";
import { parseError } from "@/lib/errors";
import { useMockData } from "@/lib/config";

export function SignIn() {
  const navigate = useNavigate();
  const [signIn] = useSignInMutation();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<SignInInput>({
    resolver: zodResolver(signInSchema),
  });

  const onSubmit = async ({ email }: SignInInput) => {
    try {
      if (useMockData) {
        mockSignInResponse();
      } else {
        await signIn({ email }).unwrap();
      }
      sessionStorage.setItem("pendingEmail", email);

      navigate("/otp");
    } catch (err) {
      setError("email", { message: parseError(err) });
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

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
          <Input
            id="email"
            type="email"
            label="Email"
            placeholder="Enter your email"
            error={errors.email?.message}
            {...register("email")}
          />

          <Button
            type="submit"
            variant="default"
            className="w-full h-[61px] mt-4"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Signing in..." : "Sign In"}
          </Button>
        </form>
      </div>
    </main>
  );
}
