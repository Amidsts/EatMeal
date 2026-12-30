import appConfig from "configs";
import sendMail from "..";

export async function sendOtpEmail(
  email: string,
  otp: string,
  ttlSeconds: number,
) {
  const subject = "Verify your eatMeal OTP";
  const minutes = Math.max(1, Math.round(ttlSeconds / 60));
  const html = `
    <p>Hi there,</p>
    <p>Your eatMeal code is: <h4>${otp}</h4></p>
    <p>This code will expire in ${minutes} minute${minutes === 1 ? "" : "s"}.</p>
    <p>If you did not request this code, please ignore this email.</p>
    <p>Best regards,<br/>The eatMeal Team</p>
  `;

  if (appConfig.isDev) {
    console.log({ html });
    return;
  }
  await sendMail({ to: email, subject, html });
}
