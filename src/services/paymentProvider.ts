import crypto from "crypto";
import Razorpay from "razorpay";
import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";

export interface CreateOrderInput {
  amountInRupees: number;
  receipt: string;
  notes?: Record<string, string>;
}

export interface PaymentOrderResult {
  provider: "mock" | "razorpay";
  orderId: string;
  amountInPaise: number;
  currency: string;
  keyId?: string;
}

export interface VerifyPaymentInput {
  orderId: string;
  paymentId: string;
  signature: string;
}

export interface RefundInput {
  paymentId: string;
  amountInRupees: number;
  notes?: Record<string, string>;
}

export interface RefundResult {
  refundId: string;
  status: string;
}

export interface PaymentProvider {
  readonly providerName: "mock" | "razorpay";
  createOrder(input: CreateOrderInput): Promise<PaymentOrderResult>;
  verifySignature(input: VerifyPaymentInput): boolean;
  verifyWebhookSignature(rawBody: string, signature: string): boolean;
  refund(input: RefundInput): Promise<RefundResult>;
}

class MockPaymentProvider implements PaymentProvider {
  readonly providerName = "mock" as const;

  async createOrder(input: CreateOrderInput): Promise<PaymentOrderResult> {
    const orderId = `order_mock_${crypto.randomBytes(6).toString("hex")}`;
    return {
      provider: "mock",
      orderId,
      amountInPaise: Math.round(input.amountInRupees * 100),
      currency: "INR",
      keyId: "rzp_test_mock_key",
    };
  }

  verifySignature(input: VerifyPaymentInput): boolean {
    if (!input.orderId || !input.paymentId || !input.signature) return false;
    const expected = crypto
      .createHmac("sha256", env.jwtAccessSecret)
      .update(`${input.orderId}|${input.paymentId}`)
      .digest("hex");
    if (input.signature === expected) return true;
    // Allow deterministic mock client signature when client uses mock checkout flow
    return (
      input.orderId.startsWith("order_mock_") &&
      input.paymentId.startsWith("pay_mock_") &&
      input.signature === `sig_mock_${input.orderId}`
    );
  }

  verifyWebhookSignature(rawBody: string, signature: string): boolean {
    if (!env.razorpayWebhookSecret) return true;
    const expected = crypto
      .createHmac("sha256", env.razorpayWebhookSecret)
      .update(rawBody)
      .digest("hex");
    return expected === signature;
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    return {
      refundId: `rfnd_mock_${crypto.randomBytes(5).toString("hex")}`,
      status: `processed (${input.amountInRupees} INR)`,
    };
  }
}

class RazorpayPaymentProvider implements PaymentProvider {
  readonly providerName = "razorpay" as const;
  private client: Razorpay;

  constructor() {
    if (!env.razorpayKeyId || !env.razorpayKeySecret) {
      throw new AppError(
        "Razorpay test keys are not configured (set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET or PAYMENT_PROVIDER=mock)",
        503,
        "RAZORPAY_NOT_CONFIGURED",
      );
    }
    this.client = new Razorpay({
      key_id: env.razorpayKeyId,
      key_secret: env.razorpayKeySecret,
    });
  }

  async createOrder(input: CreateOrderInput): Promise<PaymentOrderResult> {
    const amountInPaise = Math.round(input.amountInRupees * 100);
    const order = await this.client.orders.create({
      amount: amountInPaise,
      currency: "INR",
      receipt: input.receipt,
      notes: input.notes,
    });
    return {
      provider: "razorpay",
      orderId: order.id,
      amountInPaise,
      currency: "INR",
      keyId: env.razorpayKeyId,
    };
  }

  verifySignature(input: VerifyPaymentInput): boolean {
    const body = `${input.orderId}|${input.paymentId}`;
    const expected = crypto
      .createHmac("sha256", env.razorpayKeySecret)
      .update(body)
      .digest("hex");
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(input.signature, "utf8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  verifyWebhookSignature(rawBody: string, signature: string): boolean {
    if (!env.razorpayWebhookSecret) return false;
    const expected = crypto
      .createHmac("sha256", env.razorpayWebhookSecret)
      .update(rawBody)
      .digest("hex");
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(signature, "utf8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    const res = await this.client.payments.refund(input.paymentId, {
      amount: Math.round(input.amountInRupees * 100),
      notes: input.notes,
    });
    return {
      refundId: res.id,
      status: res.status || "processed",
    };
  }
}

export function getPaymentProvider(): PaymentProvider {
  if (env.paymentProvider === "razorpay") {
    return new RazorpayPaymentProvider();
  }
  return new MockPaymentProvider();
}
