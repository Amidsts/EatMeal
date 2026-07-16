import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate } from "react-router-dom";
import { Button, Text, Input } from "@/ui";
import { signUpSchema, type SignUpInput } from "@/lib/schemas";
import { useSignUpMutation, mockSignUpResponse } from "@/store/api";
import { parseError } from "@/lib/errors";
import { useMockData } from "@/lib/config";

export function SignUp() {
  const navigate = useNavigate();
  const [signUp] = useSignUpMutation();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<SignUpInput>({
    resolver: zodResolver(signUpSchema),
  });

  const onSubmit = async ({ email }: SignUpInput) => {
    try {
      if (useMockData) {
        mockSignUpResponse();
      } else {
        await signUp({ email }).unwrap();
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
          Create Account
        </Text>
        <Text className="mb-8 text-foreground">
          Sign up to get started with EatMeal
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
            {isSubmitting ? "Signing up..." : "Sign Up"}
          </Button>
        </form>
      </div>
    </main>
  );
}
