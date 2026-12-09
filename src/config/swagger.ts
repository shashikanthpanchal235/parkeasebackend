import swaggerJsdoc from "swagger-jsdoc";
import { env } from "./env.js";

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: "3.0.3",
    info: {
      title: "ParkEase / ParkEasy API",
      version: "1.0.0",
      description:
        "REST API for Bengaluru parking discovery, live slot holds (Socket.IO), bookings, Razorpay/Mock payments, PDF e-tickets, and admin management.",
    },
    servers: [
      {
        url: `http://localhost:${env.port}/api`,
        description: "Local server",
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
        cookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: "accessToken",
        },
      },
    },
    paths: {
      "/health": {
        get: {
          tags: ["System"],
          summary: "Health check",
          responses: { "200": { description: "Server is healthy" } },
        },
      },
      "/auth/send-otp": {
        post: {
          tags: ["Auth"],
          summary: "Send OTP to phone or email",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["identifier"],
                  properties: { identifier: { type: "string", example: "+919876543210" } },
                },
              },
            },
          },
          responses: { "200": { description: "OTP sent" } },
        },
      },
      "/auth/verify-otp": {
        post: {
          tags: ["Auth"],
          summary: "Verify OTP and issue JWT cookies",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["identifier", "otp"],
                  properties: {
                    identifier: { type: "string" },
                    otp: { type: "string", example: "123456" },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "Authenticated" } },
        },
      },
      "/auth/google": {
        post: {
          tags: ["Auth"],
          summary: "Sign in with Google ID token",
          responses: { "200": { description: "Authenticated" } },
        },
      },
      "/auth/me": {
        get: {
          tags: ["Auth"],
          summary: "Get current authenticated user",
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { "200": { description: "Current user profile" } },
        },
      },
      "/lots": {
        get: {
          tags: ["Lots"],
          summary: "Search parking lots with geospatial distance, filters, and live slot counts",
          parameters: [
            { name: "location", in: "query", schema: { type: "string" } },
            { name: "lat", in: "query", schema: { type: "number" } },
            { name: "lng", in: "query", schema: { type: "number" } },
            { name: "date", in: "query", schema: { type: "string", example: "2025-06-24" } },
            { name: "entryTime", in: "query", schema: { type: "string", example: "10:00" } },
            { name: "exitTime", in: "query", schema: { type: "string", example: "13:00" } },
            { name: "vehicleType", in: "query", schema: { type: "string", enum: ["Bike", "Car", "SUV", "EV"] } },
            { name: "maxPrice", in: "query", schema: { type: "number" } },
            { name: "covered", in: "query", schema: { type: "boolean" } },
            { name: "ev", in: "query", schema: { type: "boolean" } },
            { name: "cctv", in: "query", schema: { type: "boolean" } },
            { name: "distanceRange", in: "query", schema: { type: "string" } },
            { name: "sort", in: "query", schema: { type: "string" } },
          ],
          responses: { "200": { description: "Paginated lots list" } },
        },
      },
      "/lots/{id}": {
        get: {
          tags: ["Lots"],
          summary: "Get lot details, pricing table, floors, and reviews",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Lot details" } },
        },
      },
      "/lots/{id}/slots": {
        get: {
          tags: ["Slots"],
          summary: "Get slots for a lot & floor with live window availability",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Slots list" } },
        },
      },
      "/slots/hold": {
        post: {
          tags: ["Slots"],
          summary: "Create a 10-minute temporary slot hold",
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { "201": { description: "Slot held" } },
        },
      },
      "/bookings": {
        get: {
          tags: ["Bookings"],
          summary: "List current user's bookings",
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { "200": { description: "User bookings" } },
        },
        post: {
          tags: ["Bookings"],
          summary: "Create booking and payment order from a slot hold",
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { "201": { description: "Booking & payment order created" } },
        },
      },
      "/payments/verify": {
        post: {
          tags: ["Payments"],
          summary: "Verify payment signature and confirm booking",
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { "200": { description: "Booking confirmed" } },
        },
      },
      "/bookings/{bookingId}/ticket.pdf": {
        get: {
          tags: ["Bookings"],
          summary: "Download PDF e-ticket or receipt",
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { "200": { description: "PDF file stream" } },
        },
      },
      "/admin/overview": {
        get: {
          tags: ["Admin"],
          summary: "Admin / Owner dashboard KPIs, charts, and recent bookings",
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { "200": { description: "Overview analytics" } },
        },
      },
    },
  },
  apis: [],
};

export const swaggerSpec = swaggerJsdoc(options);
