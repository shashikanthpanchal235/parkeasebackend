import { Router } from "express";
import { asyncHandler } from "../utils/asyncHandler.js";
import { optionalAuth } from "../middleware/auth.js";
import * as lotController from "../controllers/lotController.js";

const router = Router();

router.get("/", asyncHandler(lotController.searchLotsHandler));
router.get("/:id", asyncHandler(lotController.getLotDetailsHandler));
router.get("/:id/slots", optionalAuth, asyncHandler(lotController.getLotSlotsHandler));

export default router;
