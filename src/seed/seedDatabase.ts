import { User } from "../models/User.js";
import { Lot } from "../models/Lot.js";
import { Slot } from "../models/Slot.js";
import { Booking } from "../models/Booking.js";
import { SlotAllocation, getTimeSlices } from "../models/SlotAllocation.js";
import { PromoCode } from "../models/PromoCode.js";
import { Review } from "../models/Review.js";
import { Notification } from "../models/Notification.js";
import { calculateBookingPrice } from "../utils/pricing.js";

const PHOTOS = [
  "https://images.unsplash.com/photo-1571321871881-529118c9d005?auto=format&fit=crop&w=1200&q=82",
  "https://images.unsplash.com/photo-1655565878596-f909f7862e58?auto=format&fit=crop&w=1200&q=82",
  "https://images.unsplash.com/photo-1755436123319-0c58f586319a?auto=format&fit=crop&w=1200&q=82",
  "https://images.unsplash.com/photo-1662903260958-43ba731d8a7c?auto=format&fit=crop&w=1200&q=82",
  "https://images.unsplash.com/photo-1661592409266-609fbaba5421?auto=format&fit=crop&w=1200&q=82",
  "https://images.unsplash.com/photo-1645685247258-6b56e9e469ed?auto=format&fit=crop&w=1200&q=82",
];

export async function seedDatabase(options: { ifEmpty?: boolean } = {}): Promise<void> {
  if (options.ifEmpty) {
    const existingLots = await Lot.countDocuments();
    if (existingLots > 0) {
      return;
    }
  } else {
    await Promise.all([
      Notification.deleteMany({}),
      Review.deleteMany({}),
      SlotAllocation.deleteMany({}),
      Booking.deleteMany({}),
      Slot.deleteMany({}),
      Lot.deleteMany({}),
      PromoCode.deleteMany({}),
      User.deleteMany({}),
    ]);
  }

  const [adminUser, ownerUser, driverUser, arjunUser, nishaUser] = await User.create([
    {
      name: "Admin ParkEasy",
      email: "admin@parkease.in",
      phone: "+919000000001",
      role: "admin",
    },
    {
      name: "Shruti Kumar",
      email: "shruti@parkease.in",
      phone: "+919000000002",
      role: "owner",
    },
    {
      name: "Aarav Mehta",
      email: "aarav@parkease.in",
      phone: "+919876543210",
      role: "user",
    },
    {
      name: "Arjun K.",
      email: "arjun@parkease.in",
      phone: "+919876543211",
      role: "user",
    },
    {
      name: "Nisha Rao",
      email: "nisha@parkease.in",
      phone: "+919876543212",
      role: "user",
    },
  ]);

  const lotsData = [
    {
      name: "Phoenix Marketcity",
      area: "Whitefield Main Road",
      address: "Whitefield Main Road, Mahadevapura, Bengaluru",
      coordinates: [77.697, 12.9968] as [number, number],
      images: [PHOTOS[0], PHOTOS[2], PHOTOS[3], PHOTOS[1]],
      rating: 4.8,
      reviewCount: 426,
      covered: true,
      ev: true,
      cctv: true,
      floors: ["Ground Floor", "Level 1", "Level 2"],
      amenities: [
        "24/7 security",
        "CCTV",
        "EV charging",
        "Covered",
        "FASTag entry",
        "Attendant",
      ],
      pricing: {
        Bike: { hourly: 20, dailyCap: 180 },
        Car: { hourly: 40, dailyCap: 350 },
        SUV: { hourly: 40, dailyCap: 350 },
        EV: { hourly: 40, dailyCap: 350 },
      },
      operatingHours: { open: "00:00", close: "23:59", is24x7: true },
      owner: ownerUser._id,
    },
    {
      name: "Kempegowda Airport T1",
      area: "Devanahalli",
      address: "Terminal 1, Kempegowda International Airport, Devanahalli, Bengaluru",
      coordinates: [77.7066, 13.1986] as [number, number],
      images: [PHOTOS[1], PHOTOS[0], PHOTOS[4]],
      rating: 4.7,
      reviewCount: 312,
      covered: true,
      ev: true,
      cctv: true,
      floors: ["Ground Floor", "Level 1", "Level 2"],
      amenities: [
        "24/7 security",
        "CCTV",
        "EV charging",
        "Covered",
        "FASTag entry",
        "Attendant",
      ],
      pricing: {
        Bike: { hourly: 25, dailyCap: 220 },
        Car: { hourly: 60, dailyCap: 500 },
        SUV: { hourly: 70, dailyCap: 600 },
        EV: { hourly: 60, dailyCap: 500 },
      },
      operatingHours: { open: "00:00", close: "23:59", is24x7: true },
      owner: ownerUser._id,
    },
    {
      name: "MG Road Metro Parking",
      area: "Mahatma Gandhi Road",
      address: "MG Road Metro Station, Anil Kumble Circle, Bengaluru",
      coordinates: [77.6066, 12.9756] as [number, number],
      images: [PHOTOS[2], PHOTOS[5], PHOTOS[0]],
      rating: 4.6,
      reviewCount: 189,
      covered: false,
      ev: false,
      cctv: true,
      floors: ["Ground Floor", "Level 1"],
      amenities: ["24/7 security", "CCTV", "Attendant"],
      pricing: {
        Bike: { hourly: 20, dailyCap: 150 },
        Car: { hourly: 40, dailyCap: 300 },
        SUV: { hourly: 50, dailyCap: 380 },
        EV: { hourly: 40, dailyCap: 300 },
      },
      operatingHours: { open: "05:30", close: "23:30", is24x7: false },
      owner: adminUser._id,
    },
    {
      name: "Manipal Hospital",
      area: "Old Airport Road",
      address: "98, HAL Old Airport Road, Bengaluru",
      coordinates: [77.6489, 12.9592] as [number, number],
      images: [PHOTOS[3], PHOTOS[0], PHOTOS[2]],
      rating: 4.5,
      reviewCount: 142,
      covered: true,
      ev: true,
      cctv: true,
      floors: ["Ground Floor", "Level 1"],
      amenities: ["24/7 security", "CCTV", "EV charging", "Covered", "Attendant"],
      pricing: {
        Bike: { hourly: 20, dailyCap: 160 },
        Car: { hourly: 40, dailyCap: 320 },
        SUV: { hourly: 50, dailyCap: 400 },
        EV: { hourly: 40, dailyCap: 320 },
      },
      operatingHours: { open: "00:00", close: "23:59", is24x7: true },
      owner: ownerUser._id,
    },
    {
      name: "Orion Mall",
      area: "Rajajinagar",
      address: "Brigade Gateway, Dr Rajkumar Road, Rajajinagar, Bengaluru",
      coordinates: [77.5549, 13.011] as [number, number],
      images: [PHOTOS[4], PHOTOS[1], PHOTOS[3]],
      rating: 4.8,
      reviewCount: 388,
      covered: true,
      ev: true,
      cctv: true,
      floors: ["Ground Floor", "Level 1", "Level 2"],
      amenities: [
        "24/7 security",
        "CCTV",
        "EV charging",
        "Covered",
        "FASTag entry",
        "Attendant",
      ],
      pricing: {
        Bike: { hourly: 20, dailyCap: 180 },
        Car: { hourly: 40, dailyCap: 350 },
        SUV: { hourly: 50, dailyCap: 420 },
        EV: { hourly: 40, dailyCap: 350 },
      },
      operatingHours: { open: "08:00", close: "23:30", is24x7: false },
      owner: adminUser._id,
    },
    {
      name: "Indiranagar Street Parking",
      area: "100 Feet Road",
      address: "100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru",
      coordinates: [77.6408, 12.9784] as [number, number],
      images: [PHOTOS[5], PHOTOS[2], PHOTOS[0]],
      rating: 4.3,
      reviewCount: 94,
      covered: false,
      ev: false,
      cctv: true,
      floors: ["Ground Floor"],
      amenities: ["CCTV", "Attendant"],
      pricing: {
        Bike: { hourly: 15, dailyCap: 120 },
        Car: { hourly: 30, dailyCap: 250 },
        SUV: { hourly: 40, dailyCap: 300 },
        EV: { hourly: 30, dailyCap: 250 },
      },
      operatingHours: { open: "06:00", close: "23:00", is24x7: false },
      owner: adminUser._id,
    },
  ];

  const createdLots = [];
  for (const data of lotsData) {
    const slotsPerFloor = 36; // A1-A12, B1-B12, C1-C12
    const lot = await Lot.create({
      name: data.name,
      area: data.area,
      address: data.address,
      city: "Bengaluru",
      location: { type: "Point", coordinates: data.coordinates },
      images: data.images,
      rating: data.rating,
      reviewCount: data.reviewCount,
      covered: data.covered,
      ev: data.ev,
      cctv: data.cctv,
      floors: data.floors,
      amenities: data.amenities,
      totalSlots: data.floors.length * slotsPerFloor,
      pricing: data.pricing,
      operatingHours: data.operatingHours,
      owner: data.owner,
      approved: true,
      isActive: true,
    });
    createdLots.push(lot);

    const slotDocs = [];
    for (const floor of data.floors) {
      for (const row of ["A", "B", "C"]) {
        for (let num = 1; num <= 12; num++) {
          const slotCode = `${row}${num}`;
          const isEv = data.ev && ((row === "A" && num === 5) || (row === "B" && num === 4) || (row === "C" && num === 6));
          const isAccessible = row === "C" && num === 1;
          const isBlocked =
            (row === "A" && num === 8) ||
            (row === "B" && num === 9) ||
            (row === "C" && num === 10);
          slotDocs.push({
            lot: lot._id,
            floor,
            slotCode,
            row,
            number: num,
            isEv,
            isCovered: data.covered,
            isAccessible,
            vehicleTypes: isEv ? ["Car", "SUV", "EV"] : ["Bike", "Car", "SUV", "EV"],
            status: isBlocked ? "blocked" : "available",
          });
        }
      }
    }
    await Slot.insertMany(slotDocs);
  }

  // Seed Promo Codes
  const nextYear = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  await PromoCode.create([
    {
      code: "PARK20",
      description: "20% off up to ₹50 on any parking booking",
      discountType: "percent",
      value: 20,
      maxDiscount: 50,
      minOrderAmount: 40,
      expiresAt: nextYear,
      usageLimit: 1000,
      isActive: true,
    },
    {
      code: "BLR50",
      description: "Flat ₹50 off on orders above ₹100",
      discountType: "flat",
      value: 50,
      minOrderAmount: 100,
      expiresAt: nextYear,
      usageLimit: 500,
      isActive: true,
    },
    {
      code: "FIRSTFREE",
      description: "Flat ₹40 off for new Bengaluru drivers",
      discountType: "flat",
      value: 40,
      minOrderAmount: 40,
      expiresAt: nextYear,
      usageLimit: 500,
      isActive: true,
    },
  ]);

  // Seed sample bookings across past/upcoming days for rich Admin charts & My Bookings
  const phoenix = createdLots[0];
  const kemp = createdLots[1];
  const mgRoad = createdLots[2];
  const manipal = createdLots[3];
  const orion = createdLots[4];
  const indiranagar = createdLots[5];

  const findSlot = async (lotId: unknown, slotCode: string, floor = "Ground Floor") => {
    const slot = await Slot.findOne({ lot: lotId, floor, slotCode });
    if (!slot) throw new Error(`Seed slot ${slotCode} missing`);
    return slot;
  };

  const now = new Date();
  const daysFromNow = (deltaDays: number, hour: number, durationHrs: number) => {
    const start = new Date(now);
    start.setDate(start.getDate() + deltaDays);
    start.setHours(hour, 0, 0, 0);
    const end = new Date(start.getTime() + durationHrs * 60 * 60 * 1000);
    return { start, end };
  };

  const sampleDefs = [
    {
      bookingId: "PKG-742891",
      transactionId: "TXN8421913",
      user: driverUser,
      lot: phoenix,
      slotCode: "B12",
      status: "confirmed" as const,
      vehicleNumber: "KA 01 AB 1234",
      ...daysFromNow(1, 10, 3),
    },
    {
      bookingId: "PKG-742812",
      transactionId: "TXN8421802",
      user: nishaUser,
      lot: phoenix,
      slotCode: "A4",
      status: "confirmed" as const,
      vehicleNumber: "KA 03 MG 4521",
      ...daysFromNow(1, 9, 3),
    },
    {
      bookingId: "PKG-629145",
      transactionId: "TXN7712408",
      user: driverUser,
      lot: mgRoad,
      slotCode: "A8",
      status: "completed" as const,
      vehicleNumber: "KA 01 AB 1234",
      ...daysFromNow(-2, 14, 3),
    },
    {
      bookingId: "PKG-510284",
      transactionId: "TXN6209411",
      user: driverUser,
      lot: orion,
      slotCode: "C7",
      status: "cancelled" as const,
      vehicleNumber: "KA 01 AB 1234",
      ...daysFromNow(-4, 17, 3),
    },
    {
      bookingId: "PKG-492014",
      transactionId: "TXN5927401",
      user: driverUser,
      lot: manipal,
      slotCode: "A11",
      status: "completed" as const,
      vehicleNumber: "KA 01 AB 1234",
      ...daysFromNow(-5, 9, 2),
    },
    {
      bookingId: "PKG-382942",
      transactionId: "TXN4890127",
      user: arjunUser,
      lot: phoenix,
      slotCode: "B5",
      status: "completed" as const,
      vehicleNumber: "KA 05 MN 9981",
      ...daysFromNow(-1, 11, 3),
    },
    {
      bookingId: "PKG-291057",
      transactionId: "TXN3910284",
      user: nishaUser,
      lot: phoenix,
      slotCode: "C8",
      status: "completed" as const,
      vehicleNumber: "KA 03 MG 4521",
      ...daysFromNow(-3, 18, 2),
    },
    {
      bookingId: "PKG-187429",
      transactionId: "TXN2821075",
      user: arjunUser,
      lot: kemp,
      slotCode: "B2",
      status: "completed" as const,
      vehicleNumber: "KA 05 MN 9981",
      ...daysFromNow(-6, 6, 4),
    },
    {
      bookingId: "PKG-091284",
      transactionId: "TXN1284092",
      user: driverUser,
      lot: indiranagar,
      slotCode: "A3",
      status: "completed" as const,
      vehicleNumber: "KA 01 AB 1234",
      ...daysFromNow(-3, 13, 3),
    },
  ];

  const createdBookings = [];
  for (const def of sampleDefs) {
    const slot = await findSlot(def.lot._id, def.slotCode);
    // Ensure slot isn't blocked if we put a booking on it
    if (slot.status === "blocked") {
      slot.status = "available";
      await slot.save();
    }
    const pricing = calculateBookingPrice(def.lot.pricing, "Car", def.start, def.end);
    const booking = await Booking.create({
      bookingId: def.bookingId,
      transactionId: def.transactionId,
      user: def.user._id,
      lot: def.lot._id,
      slot: slot._id,
      floor: slot.floor,
      slotCode: slot.slotCode,
      vehicleType: "Car",
      vehicleNumber: def.vehicleNumber,
      startTime: def.start,
      endTime: def.end,
      status: def.status,
      pricing,
      payment: {
        provider: "mock",
        method: "UPI",
        orderId: `order_${def.bookingId}`,
        paymentId: `pay_${def.transactionId}`,
        status: def.status === "cancelled" ? "refunded" : "paid",
        paidAt: def.start,
        ...(def.status === "cancelled"
          ? { refundId: `rfnd_${def.transactionId}`, refundAmount: pricing.totalAmount, refundedAt: def.start }
          : {}),
      },
      qrData: JSON.stringify({ bookingId: def.bookingId, lotId: String(def.lot._id), slot: slot.slotCode }),
      ...(def.status === "completed" ? { checkedInAt: def.start, checkedOutAt: def.end } : {}),
      ...(def.status === "cancelled" ? { cancelledAt: def.start } : {}),
    });
    createdBookings.push(booking);

    if (def.status === "confirmed") {
      const slices = getTimeSlices(def.start, def.end);
      await SlotAllocation.insertMany(
        slices.map((sliceStart) => ({
          slot: slot._id,
          booking: booking._id,
          sliceStart,
        })),
      );
    }
  }

  // Seed Reviews
  const arjunBooking = createdBookings.find((b) => b.bookingId === "PKG-382942");
  if (arjunBooking) {
    await Review.create({
      lot: phoenix._id,
      user: arjunUser._id,
      booking: arjunBooking._id,
      rating: 5,
      comment:
        "Easy to find, spacious bays and a very smooth entry. The location pin was spot on.",
    });
  }

  const aaravCompleted = createdBookings.find((b) => b.bookingId === "PKG-629145");
  if (aaravCompleted) {
    await Review.create({
      lot: mgRoad._id,
      user: driverUser._id,
      booking: aaravCompleted._id,
      rating: 5,
      comment: "Right next to MG Road Metro entrance. Quick scan and zero hassle.",
    });
  }

  // Seed initial notification for demo user
  await Notification.create({
    user: driverUser._id,
    type: "booking_confirmed",
    title: "Booking confirmed: PKG-742891",
    message: "Your spot B12 at Phoenix Marketcity is reserved.",
    bookingId: "PKG-742891",
  });

  console.log("[Seed] Seeded 5 users, 6 Bengaluru lots, slots, 3 promo codes, 9 bookings, and reviews.");
}
