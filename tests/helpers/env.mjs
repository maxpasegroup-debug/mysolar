import { randomBytes } from "node:crypto";
export function unitEnvironment() {
  delete process.env.AUTH_PIN_PEPPER;
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.AUTH_REQUIRE_VERIFIED_EMAIL = "false";
  process.env.AUTH_REQUIRE_PRIVILEGED_MFA = "false";
  process.env.NODE_ENV = "test";
  process.env.APP_ORIGIN = "http://localhost:3000";
  process.env.DATABASE_URL = "postgresql://unit:unit@127.0.0.1:1/mysolar_unit";
  process.env.DATABASE_SSL = "disable";
  process.env.SESSION_SECRET = randomBytes(48).toString("hex");
  process.env.LOGO_ALLOWED_HOSTS = "images.test.invalid";
  process.env.PRODUCT_IMAGE_ALLOWED_HOSTS = "images.test.invalid";
  process.env.INVITATION_DELIVERY = "email";
  for (const name of [
    "RAZORPAY_BILLING_MODE",
    "RAZORPAY_KEY_ID",
    "RAZORPAY_KEY_SECRET",
    "RAZORPAY_WEBHOOK_SECRET",
    "RAZORPAY_LIVE_ENABLED",
    "FILE_SCAN_URL",
    "FILE_SCAN_KEY",
    "OPS_ALERT_RECIPIENT",
    "OPS_ALERTS_ENABLED",
    "RESEND_API_KEY",
    "SMTP_HOST",
    "SMTP_USER",
    "SMTP_PASSWORD",
    "MAIL_FROM",
    "SIA_API_KEY",
    "SIA_PROVIDER_URL",
    "SIA_MODEL",
    "STAGING_MODE",
    "STAGING_ACCESS_USER",
    "STAGING_ACCESS_PASSWORD",
    "STAGING_EMAIL_RECIPIENTS",
  ])
    delete process.env[name];
  process.env.SIA_PROVIDER = "disabled";
}
