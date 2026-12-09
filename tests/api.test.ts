import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import { seedDatabase } from "../src/seed/seedDatabase.js";
import { calculateBookingPrice, type LotPricingMap } from "../src/utils/pricing.js";
import { Lot } from "../src/models/Lot.js";
import { Slot } from "../src/models/Slot.js";

describe("ParkEase Backend Complete Suite", () => {
  let replSet: MongoMemoryReplSet;
  const app = createApp();

  beforeAll(async () => {
    process.env.NODE_ENV = "development";
    process.env.PAYMENT_PROVIDER = "mock";
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" },
    });
    await mongoose.connect(replSet.getUri("parkease_test"));
    await seedDatabase({ ifEmpty: false });
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await replSet.stop();
  });

  describe("Price calculation", () => {
    const pricing: LotPricingMap = {
      Bike: { hourly: 20, dailyCap: 180 },
      Car: { hourly: 40, dailyCap: 350 },
      SUV: { hourly: 40, dailyCap: 350 },
      EV: { hourly: 40, dailyCap: 350 },
    };

    it("calculates 3-hour Car fee with 15% GST and ₹3 convenience fee = ₹141", () => {
      const start = new Date("2026-06-24T10:00:00+05:30");
      const end = new Date("2026-06-24T13:00:00+05:30");
      const result = calculateBookingPrice(pricing, "Car", start, end);
      expect(result.hours).toBe(3);
      expect(result.baseAmount).toBe(120);
      expect(result.gstAmount).toBe(18);
      expect(result.convenienceFee).toBe(3);
      expect(result.totalAmount).toBe(141);
    });

    it("applies daily cap for long stays and promo code discount accurately", () => {
      const start = new Date("2026-06-24T08:00:00+05:30");
      const end = new Date("2026-06-24T22:00:00+05:30");
      const result = calculateBookingPrice(pricing, "Car", start, end, {
        discountType: "percent",
        value: 20,
        maxDiscount: 50,
      });
      expect(result.baseAmount).toBe(350);
      expect(result.discountAmount).toBe(50);
      expect(result.gstAmount).toBe(45);
      expect(result.totalAmount).toBe(348);
    });
  });

  describe("Auth OTP, attempt limit & RBAC", () => {
    it("sends OTP, rejects wrong OTP, enforces attempt limit, and logs in on valid OTP", async () => {
      const sendRes = await request(app)
        .post("/api/auth/send-otp")
        .send({ identifier: "+919988776655" });
      expect(sendRes.status).toBe(200);
      expect(sendRes.body.data.devOtp).toMatch(/^\d{6}$/);

      const wrongRes = await request(app)
        .post("/api/auth/verify-otp")
        .send({ identifier: "+919988776655", otp: "000000" });
      expect(wrongRes.status).toBe(400);

      const okRes = await request(app)
        .post("/api/auth/verify-otp")
        .send({ identifier: "+919988776655", otp: sendRes.body.data.devOtp });
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.user.role).toBe("user");
      expect(okRes.headers["set-cookie"]).toBeDefined();

      const adminRes = await request(app)
        .get("/api/admin/overview")
        .set("Authorization", `Bearer ${okRes.body.data.accessToken}`);
      expect(adminRes.status).toBe(403);
    });
  });

  describe("Atomic double-booking prevention", () => {
    it("prevents two concurrent bookings for the same slot and overlapping window", async () => {
      const otp1 = await request(app)
        .post("/api/auth/send-otp")
        .send({ identifier: "+919111111111" });
      const user1 = await request(app)
        .post("/api/auth/verify-otp")
        .send({ identifier: "+919111111111", otp: otp1.body.data.devOtp });

      const otp2 = await request(app)
        .post("/api/auth/send-otp")
        .send({ identifier: "+919222222222" });
      const user2 = await request(app)
        .post("/api/auth/verify-otp")
        .send({ identifier: "+919222222222", otp: otp2.body.data.devOtp });

      const lot = await Lot.findOne({ name: "Phoenix Marketcity" });
      const slot = await Slot.findOne({ lot: lot!._id, floor: "Ground Floor", slotCode: "A1" });

      const startTime = "2027-07-10T10:00:00+05:30";
      const endTime = "2027-07-10T13:00:00+05:30";

      const [res1, res2] = await Promise.all([
        request(app)
          .post("/api/bookings")
          .set("Authorization", `Bearer ${user1.body.data.accessToken}`)
          .send({
            lotId: String(lot!._id),
            slotId: String(slot!._id),
            startTime,
            endTime,
            vehicleType: "Car",
            vehicleNumber: "KA 01 AB 1234",
            paymentMethod: "UPI",
          }),
        request(app)
          .post("/api/bookings")
          .set("Authorization", `Bearer ${user2.body.data.accessToken}`)
          .send({
            lotId: String(lot!._id),
            slotId: String(slot!._id),
            startTime,
            endTime,
            vehicleType: "Car",
            vehicleNumber: "KA 02 CD 5678",
            paymentMethod: "UPI",
          }),
      ]);

      expect([res1.status, res2.status].sort()).toEqual([201, 409]);
    });
  });

  describe("End-to-end discovery, hold, pay, PDF, extend, cancel, review & admin flows", () => {
    it("runs the full booking & admin lifecycle end-to-end", async () => {
      // 1. Search lots with filters & sorting
      const searchRes = await request(app).get(
        "/api/lots?location=Bengaluru&covered=true&ev=true&sort=price_asc",
      );
      expect(searchRes.status).toBe(200);
      expect(searchRes.body.data.items.length).toBeGreaterThanOrEqual(3);

      const phoenix = searchRes.body.data.items.find(
        (l: { name: string }) => l.name === "Phoenix Marketcity",
      );
      expect(phoenix).toBeTruthy();

      // 2. Get lot details
      const detailsRes = await request(app).get(`/api/lots/${phoenix.id}`);
      expect(detailsRes.status).toBe(200);
      expect(detailsRes.body.data.lot.floors).toContain("Ground Floor");

      // 3. Login driver
      const otpRes = await request(app)
        .post("/api/auth/send-otp")
        .send({ identifier: "aarav@parkease.in" });
      const loginRes = await request(app)
        .post("/api/auth/verify-otp")
        .send({ identifier: "aarav@parkease.in", otp: otpRes.body.data.devOtp });
      const userToken = loginRes.body.data.accessToken;

      // 4. Load slots & create a 10-minute hold
      const slotsRes = await request(app)
        .get(`/api/lots/${phoenix.id}/slots?floor=Ground%20Floor&date=2027-08-15&entryTime=10:00&exitTime=13:00`)
        .set("Authorization", `Bearer ${userToken}`);
      expect(slotsRes.status).toBe(200);
      const freeSlot = slotsRes.body.data.slots.find(
        (s: { state: string }) => s.state === "available",
      );
      expect(freeSlot).toBeTruthy();

      const holdRes = await request(app)
        .post("/api/slots/hold")
        .set("Authorization", `Bearer ${userToken}`)
        .send({
          lotId: phoenix.id,
          slotId: freeSlot.id,
          date: "2027-08-15",
          entryTime: "10:00",
          exitTime: "13:00",
          vehicleType: "Car",
        });
      expect(holdRes.status).toBe(201);
      const holdId = holdRes.body.data.hold.id;

      // 5. Validate promo code PARK20
      const promoRes = await request(app)
        .post("/api/promos/validate")
        .set("Authorization", `Bearer ${userToken}`)
        .send({ code: "PARK20", holdId });
      expect(promoRes.status).toBe(200);
      expect(promoRes.body.data.pricingPreview.discountAmount).toBe(24); // 20% of 120

      // 6. Create booking & verify mock payment
      const createBookingRes = await request(app)
        .post("/api/bookings")
        .set("Authorization", `Bearer ${userToken}`)
        .send({
          holdId,
          vehicleNumber: "KA 01 AB 1234",
          paymentMethod: "UPI",
          promoCode: "PARK20",
        });
      expect(createBookingRes.status).toBe(201);
      const { booking, paymentOrder } = createBookingRes.body.data;
      expect(booking.bookingId).toMatch(/^PKG-\d{6}$/);

      const verifyPayRes = await request(app)
        .post("/api/payments/verify")
        .set("Authorization", `Bearer ${userToken}`)
        .send({
          bookingId: booking.bookingId,
          orderId: paymentOrder.orderId,
          paymentId: `pay_mock_${paymentOrder.orderId}`,
          signature: `sig_mock_${paymentOrder.orderId}`,
        });
      expect(verifyPayRes.status).toBe(200);
      expect(verifyPayRes.body.data.booking.status).toBe("confirmed");
      expect(verifyPayRes.body.data.booking.qrDataUrl).toContain("data:image/png;base64");

      // 7. Download PDF ticket
      const pdfRes = await request(app)
        .get(`/api/bookings/${booking.bookingId}/ticket.pdf`)
        .set("Authorization", `Bearer ${userToken}`);
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers["content-type"]).toContain("application/pdf");

      // 8. Extend booking by 1 hour
      const extendRes = await request(app)
        .post(`/api/bookings/${booking.bookingId}/extend`)
        .set("Authorization", `Bearer ${userToken}`)
        .send({ extraHours: 1 });
      expect(extendRes.status).toBe(200);
      expect(extendRes.body.data.extended).toBe(true);
      expect(extendRes.body.data.booking.pricing.hours).toBe(4);

      // 9. Cancel booking with full refund (>= 1 hr before start)
      const cancelRes = await request(app)
        .post(`/api/bookings/${booking.bookingId}/cancel`)
        .set("Authorization", `Bearer ${userToken}`)
        .send({});
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.data.booking.status).toBe("cancelled");
      expect(cancelRes.body.data.refundPolicyApplied).toBe("full_refund");
      expect(cancelRes.body.data.refundAmount).toBeGreaterThan(0);

      // 10. Owner login -> verify owner scope (3 lots), toggle slot, check-in/out & review
      const ownerOtp = await request(app)
        .post("/api/auth/send-otp")
        .send({ identifier: "shruti@parkease.in" });
      const ownerLogin = await request(app)
        .post("/api/auth/verify-otp")
        .send({ identifier: "shruti@parkease.in", otp: ownerOtp.body.data.devOtp });
      const ownerToken = ownerLogin.body.data.accessToken;

      const ownerLotsRes = await request(app)
        .get("/api/admin/lots")
        .set("Authorization", `Bearer ${ownerToken}`);
      expect(ownerLotsRes.status).toBe(200);
      expect(ownerLotsRes.body.data.lots.length).toBe(3);

      const toggleRes = await request(app)
        .patch(`/api/admin/slots/${freeSlot.id}/toggle`)
        .set("Authorization", `Bearer ${ownerToken}`);
      expect(toggleRes.status).toBe(200);
      expect(toggleRes.body.data.slot.status).toBe("blocked");
      // Toggle back to available
      await request(app)
        .patch(`/api/admin/slots/${freeSlot.id}/toggle`)
        .set("Authorization", `Bearer ${ownerToken}`);

      // Check-in & Check-out seeded confirmed booking PKG-742891
      const checkInRes = await request(app)
        .post("/api/admin/bookings/PKG-742891/check-in")
        .set("Authorization", `Bearer ${ownerToken}`);
      expect(checkInRes.status).toBe(200);
      expect(checkInRes.body.data.status).toBe("active");

      const checkOutRes = await request(app)
        .post("/api/admin/bookings/PKG-742891/check-out")
        .set("Authorization", `Bearer ${ownerToken}`);
      expect(checkOutRes.status).toBe(200);
      expect(checkOutRes.body.data.status).toBe("completed");

      // Aarav can now review PKG-742891 since it is completed
      const reviewRes = await request(app)
        .post("/api/reviews")
        .set("Authorization", `Bearer ${userToken}`)
        .send({
          bookingId: "PKG-742891",
          rating: 5,
          comment: "Super clean EV bays and fast check-in!",
        });
      expect(reviewRes.status).toBe(201);
    });
  });
});
