import {
  useRef,
  useState,
  type KeyboardEvent,
  type ClipboardEvent,
} from "react";
import { Button, Text } from "@/ui";
import { otpSchema } from "@/lib/schemas";
import { useNavigate } from "react-router-dom";
import {
  useVerifyOtpMutation,
  useResendOtpMutation,
  mockVerifyOtpResponse,
  mockResendOtpResponse,
} from "@/store/api";
import { useDispatch } from "react-redux";
import { type AppDispatch } from "@/store";
import { setAuth } from "@/store/authSlice";
import { useMockData } from "@/lib/config";

const OTP_LENGTH = 6;

export function OTP() {
  const dispatch = useDispatch<AppDispatch>();
  const [verifyOtp] = useVerifyOtpMutation();
  const [resendOtp] = useResendOtpMutation();
  const [otp, setOtp] = useState<string[]>(Array(OTP_LENGTH).fill(""));
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const navigate = useNavigate();
  const email = sessionStorage.getItem("pendingEmail") ?? "";

  const focusBox = (index: number) => {
    setActiveIndex(index);
    inputs.current[index]?.focus();
  };

  const handleChange = (value: string) => {
    if (!/^[a-zA-Z0-9]*$/.test(value)) return;
    const updated = [...otp];
    updated[activeIndex] = value;
    setOtp(updated);
    if (value && activeIndex < OTP_LENGTH - 1) focusBox(activeIndex + 1);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      if (otp[activeIndex]) {
        const updated = [...otp];
        updated[activeIndex] = "";
        setOtp(updated);
      } else if (activeIndex > 0) {
        focusBox(activeIndex - 1);
      }
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData
      .getData("text")
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, OTP_LENGTH);
    const updated = [...otp];
    pasted.split("").forEach((char, i) => {
      updated[i] = char;
    });
    setOtp(updated);
    focusBox(Math.min(pasted.length, OTP_LENGTH - 1));
  };

  const handleSubmit = async () => {
    const code = otp.join("");
    const result = otpSchema.safeParse({ code });
    if (!result.success) {
      setError(result.error.issues[0].message);
      return;
    }
    setError(null);
    setLoading(true);

    try {
      const res = useMockData
        ? mockVerifyOtpResponse(email)
        : await verifyOtp({ email, code }).unwrap();

      sessionStorage.removeItem("pendingEmail");
      dispatch(setAuth({ accessToken: res?.accessToken, user: res?.user }));

      if (!res?.user?.isComplete) {
        navigate("/complete-profile");
      } else {
        navigate("/home");
      }
    } catch {
      setError("Invalid or expired code. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex justify-center">
      <div className="w-full max-w-screen-md flex flex-col justify-center px-8 pb-16">
        <Text as="h1" className="mb-2">
          Verify your email
        </Text>
        <Text className="mb-10 text-foreground opacity-70">
          Enter the 6-digit code sent to your email
        </Text>

        <div className="flex gap-3 justify-center mb-6">
          {otp.map((digit, index) => (
            <input
              key={index}
              ref={(el) => {
                inputs.current[index] = el;
              }}
              type="text"
              maxLength={1}
              value={digit}
              readOnly={index !== activeIndex}
              onClick={() => focusBox(activeIndex)}
              onChange={(e) => handleChange(e.target.value)}
              onKeyDown={(e) => handleKeyDown(e)}
              onPaste={handlePaste}
              className={`w-12 h-14 text-center text-xl font-semibold rounded-xl border outline-none text-foreground transition-colors ${
                index === activeIndex
                  ? "border-ring focus:ring-2 focus:ring-ring bg-background cursor-text"
                  : "border-ring/30 bg-background/50 text-foreground/40 cursor-default"
              }`}
            />
          ))}
        </div>

        {error && (
          <Text className="text-sm text-destructive text-center mb-4">
            {error}
          </Text>
        )}

        <Button
          variant="default"
          className="w-full h-[61px]"
          onClick={handleSubmit}
          disabled={loading}
        >
          {loading ? "Verifying..." : "Verify"}
        </Button>

        <Button
          variant="ghost"
          className="mt-2 text-primary"
          onClick={async () => {
            setOtp(Array(OTP_LENGTH).fill(""));
            focusBox(0);
            try {
              if (useMockData) {
                mockResendOtpResponse();
              } else {
                await resendOtp({ email }).unwrap();
              }
            } catch {
              setError("Could not resend code. Please try again.");
            }
          }}
        >
          Resend code
        </Button>
      </div>
    </main>
  );
}
