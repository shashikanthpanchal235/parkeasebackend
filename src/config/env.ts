import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  isDev: (process.env.NODE_ENV || "development") !== "production",
  port: parseInt(process.env.PORT || "5000", 10),
  mongodbUri: process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/parkease",
  useInMemoryDb: process.env.USE_IN_MEMORY_DB === "true",

  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET || "dev_only_access_secret_change_in_production",
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET || "dev_only_refresh_secret_change_in_production",
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m",
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",

  clientUrl: process.env.CLIENT_URL || "http://localhost:8443",
  vercelDomain: process.env.VERCEL_DOMAIN || "",

  googleClientId: process.env.GOOGLE_CLIENT_ID || "",

  paymentProvider: (process.env.PAYMENT_PROVIDER || "mock") as "mock" | "razorpay",
  razorpayKeyId: process.env.RAZORPAY_KEY_ID || "",
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || "",
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || "",

  emailProvider: (process.env.EMAIL_PROVIDER || "console") as "console" | "smtp",
  smtpHost: process.env.SMTP_HOST || "",
  smtpPort: parseInt(process.env.SMTP_PORT || "587", 10),
  smtpUser: process.env.SMTP_USER || "",
  smtpPass: process.env.SMTP_PASS || "",
  smtpFrom: process.env.SMTP_FROM || "ParkEasy <noreply@parkease.in>",

  smsProvider: (process.env.SMS_PROVIDER || "console") as "console" | "twilio" | "msg91",
  twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || "",
  twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || "",
  twilioPhoneNumber: process.env.TWILIO_PHONE_NUMBER || "",
  msg91AuthKey: process.env.MSG91_AUTH_KEY || "",
  msg91TemplateId: process.env.MSG91_TEMPLATE_ID || "",
};
