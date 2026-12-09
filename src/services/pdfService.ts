import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import type { IBooking } from "../models/Booking.js";
import type { ILot } from "../models/Lot.js";

function formatIstDateTime(d: Date): { date: string; time: string } {
  const date = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
  const time = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
  return { date, time };
}

export async function generateTicketPdfBuffer(booking: IBooking, lot: ILot): Promise<Buffer> {
  const qrBuffer = await QRCode.toBuffer(booking.qrData, {
    width: 160,
    margin: 1,
    color: { dark: "#0f172a", light: "#ffffff" },
  });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // Header
    doc
      .rect(0, 0, doc.page.width, 96)
      .fill("#1e40af");
    doc
      .fillColor("#ffffff")
      .fontSize(24)
      .font("Helvetica-Bold")
      .text("ParkEasy", 48, 30);
    doc
      .fontSize(10)
      .font("Helvetica")
      .fillColor("#bfdbfe")
      .text("OFFICIAL PARKING E-TICKET & PAYMENT RECEIPT", 48, 60);

    doc
      .fillColor("#ffffff")
      .fontSize(12)
      .font("Helvetica-Bold")
      .text(booking.status.toUpperCase(), 430, 42, { align: "right", width: 115 });

    // Lot section
    doc.fillColor("#0f172a").fontSize(18).font("Helvetica-Bold").text(lot.name, 48, 126);
    doc
      .fillColor("#475569")
      .fontSize(10)
      .font("Helvetica")
      .text(lot.address, 48, 150, { width: 320 });

    // QR Code on right
    doc.image(qrBuffer, 410, 122, { width: 130, height: 130 });
    doc
      .fontSize(8)
      .fillColor("#64748b")
      .text("Scan at entry / exit gate", 410, 256, { width: 130, align: "center" });

    const startFmt = formatIstDateTime(booking.startTime);
    const endFmt = formatIstDateTime(booking.endTime);

    // Details Grid
    const startY = 195;
    const rows: Array<[string, string]> = [
      ["Booking ID", booking.bookingId],
      ["Transaction ID", booking.transactionId || "Pending"],
      ["Slot & Floor", `${booking.slotCode} (${booking.floor})`],
      ["Vehicle", `${booking.vehicleType} · ${booking.vehicleNumber}`],
      ["Date", startFmt.date],
      ["Time Window", `${startFmt.time} - ${endFmt.time} (${booking.pricing.hours} hrs)`],
    ];

    let y = startY;
    for (const [label, value] of rows) {
      doc.fillColor("#64748b").fontSize(9).font("Helvetica-Bold").text(label.toUpperCase(), 48, y);
      doc.fillColor("#0f172a").fontSize(11).font("Helvetica").text(value, 165, y - 1);
      y += 24;
    }

    // Price Breakdown Box
    const boxY = 360;
    doc
      .roundedRect(48, boxY, doc.page.width - 96, 155, 8)
      .fillAndStroke("#f8fafc", "#e2e8f0");

    doc
      .fillColor("#1e40af")
      .fontSize(11)
      .font("Helvetica-Bold")
      .text("PAYMENT BREAKDOWN", 68, boxY + 18);

    const priceRows: Array<[string, string]> = [
      [
        `Base parking (${booking.pricing.hours} hrs @ INR ${booking.pricing.hourlyRate}/hr)`,
        `INR ${booking.pricing.baseAmount}`,
      ],
      ...(booking.pricing.discountAmount > 0
        ? [[`Promo discount (${booking.promoCode || ""})`, `- INR ${booking.pricing.discountAmount}`] as [string, string]]
        : []),
      [`GST (${booking.pricing.gstRate}%)`, `INR ${booking.pricing.gstAmount}`],
      ["Convenience fee", `INR ${booking.pricing.convenienceFee}`],
    ];

    let py = boxY + 46;
    for (const [label, amt] of priceRows) {
      doc.fillColor("#475569").fontSize(10).font("Helvetica").text(label, 68, py);
      doc.fillColor("#0f172a").text(amt, 400, py, { align: "right", width: 120 });
      py += 20;
    }

    doc
      .moveTo(68, boxY + 114)
      .lineTo(doc.page.width - 68, boxY + 114)
      .stroke("#cbd5e1");

    doc
      .fillColor("#0f172a")
      .fontSize(13)
      .font("Helvetica-Bold")
      .text("Total Paid", 68, boxY + 124);
    doc.text(`INR ${booking.pricing.totalAmount}`, 400, boxY + 124, {
      align: "right",
      width: 120,
    });

    if (booking.payment.refundAmount) {
      doc
        .fillColor("#b91c1c")
        .fontSize(10)
        .font("Helvetica-Bold")
        .text(
          `Refund Issued: INR ${booking.payment.refundAmount} (Ref: ${booking.payment.refundId || "N/A"})`,
          48,
          boxY + 170,
        );
    }

    // Footer
    doc
      .fillColor("#94a3b8")
      .fontSize(9)
      .font("Helvetica")
      .text(
        "Free cancellation up to 1 hour before entry. Need help? Contact support@parkease.in",
        48,
        740,
        { align: "center", width: doc.page.width - 96 },
      );

    doc.end();
  });
}
