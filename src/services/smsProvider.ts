import { env } from "../config/env.js";

export interface SmsProvider {
  sendOtp(phone: string, otp: string): Promise<void>;
}

class ConsoleSmsProvider implements SmsProvider {
  async sendOtp(phone: string, otp: string): Promise<void> {
    console.log(`\n[SMS DEV] To: ${phone} | Your ParkEasy OTP is: ${otp} (valid 5 mins)\n`);
  }
}

class TwilioSmsProvider implements SmsProvider {
  async sendOtp(phone: string, otp: string): Promise<void> {
    if (!env.twilioAccountSid || !env.twilioAuthToken || !env.twilioPhoneNumber) {
      throw new Error("Twilio credentials are not configured");
    }
    const url = `https://api.twilio.com/2010-04-01/Accounts/${env.twilioAccountSid}/Messages.json`;
    const body = new URLSearchParams({
      To: phone,
      From: env.twilioPhoneNumber,
      Body: `Your ParkEasy verification OTP is ${otp}. Valid for 5 minutes.`,
    });
    const auth = Buffer.from(`${env.twilioAccountSid}:${env.twilioAuthToken}`).toString("base64");
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Twilio SMS failed: ${res.status} ${text}`);
    }
  }
}

class Msg91SmsProvider implements SmsProvider {
  async sendOtp(phone: string, otp: string): Promise<void> {
    if (!env.msg91AuthKey || !env.msg91TemplateId) {
      throw new Error("MSG91 credentials are not configured");
    }
    const cleanPhone = phone.replace(/^\+/, "");
    const res = await fetch("https://control.msg91.com/api/v5/otp", {
      method: "POST",
      headers: {
        authkey: env.msg91AuthKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        template_id: env.msg91TemplateId,
        mobile: cleanPhone,
        otp,
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`MSG91 SMS failed: ${res.status} ${text}`);
    }
  }
}

export function getSmsProvider(): SmsProvider {
  if (env.smsProvider === "twilio") return new TwilioSmsProvider();
  if (env.smsProvider === "msg91") return new Msg91SmsProvider();
  return new ConsoleSmsProvider();
}
