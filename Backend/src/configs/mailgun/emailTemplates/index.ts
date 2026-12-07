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

export async function sendEmailChangedNotice(
  oldEmail: string,
  newEmail: string,
) {
  const html = `
    <p>Hi there,</p>
    <p>The email on your eatMeal account was changed to ${newEmail}.</p>
    <p>If you did not make this change, please contact support immediately.</p>
    <p>Best regards,<br/>The eatMeal Team</p>
  `;

  if (appConfig.isDev) {
    console.log({ html });
    return;
  }
  await sendMail({
    to: oldEmail,
    subject: "Your eatMeal email was changed",
    html,
  });
}

export async function sendInvitationEmail(
  email: string,
  token: string,
  expiresAt: Date,
) {
  const link = `${appConfig.webAppUrl}/admin/invitations/accept?token=${encodeURIComponent(token)}`;
  const html = `
    <p>Hi there,</p>
    <p>You have been invited to join the eatMeal admin team.</p>
    <p><a href="${link}">Accept your invitation</a></p>
    <p>This link expires on ${expiresAt.toUTCString()}.</p>
    <p>If you were not expecting this, please ignore this email.</p>
  `;

  if (appConfig.isDev) {
    console.log({ html });
    return;
  }
  await sendMail({ to: email, subject: "Your eatMeal admin invitation", html });
}
