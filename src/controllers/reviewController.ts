import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { Booking } from "../models/Booking.js";
import { Review } from "../models/Review.js";
import { Lot } from "../models/Lot.js";
import { AppError } from "../utils/AppError.js";

export async function createReviewHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { bookingId, rating, comment } = req.body;
  const booking = await Booking.findOne({ bookingId, user: req.user!._id });
  if (!booking) {
    throw new AppError("Booking not found", 404, "BOOKING_NOT_FOUND");
  }
  if (booking.status !== "completed") {
    throw new AppError(
      "You can review a parking lot only after completing a booking",
      400,
      "BOOKING_NOT_COMPLETED",
    );
  }

  const existing = await Review.findOne({ booking: booking._id });
  if (existing) {
    throw new AppError("You have already reviewed this booking", 409, "ALREADY_REVIEWED");
  }

  const review = await Review.create({
    lot: booking.lot,
    user: req.user!._id,
    booking: booking._id,
    rating,
    comment,
  });

  const stats = await Review.aggregate<{ avg: number; count: number }>([
    { $match: { lot: booking.lot } },
    { $group: { _id: "$lot", avg: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);

  const lot = await Lot.findById(booking.lot);
  if (lot && stats[0]) {
    lot.rating = Number(stats[0].avg.toFixed(1));
    lot.reviewCount = Math.max(lot.reviewCount, stats[0].count);
    await lot.save();
  }

  res.status(201).json({
    success: true,
    data: {
      review: {
        id: String(review._id),
        userName: req.user!.name,
        rating: review.rating,
        comment: review.comment,
        createdAt: review.createdAt,
      },
      lotRating: lot?.rating,
      reviewCount: lot?.reviewCount,
    },
  });
}

export async function getLotReviewsHandler(req: AuthenticatedRequest, res: Response): Promise<void> {
  const reviews = await Review.find({ lot: req.params.lotId })
    .populate("user", "name")
    .sort({ createdAt: -1 })
    .limit(50);

  res.json({
    success: true,
    data: {
      reviews: reviews.map((r) => ({
        id: String(r._id),
        userName: (r.user as unknown as { name?: string })?.name || "Driver",
        rating: r.rating,
        comment: r.comment,
        createdAt: r.createdAt,
      })),
    },
  });
}
