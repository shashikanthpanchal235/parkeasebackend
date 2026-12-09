import { Router } from "express";
import { asyncHandler } from "../utils/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import * as notificationController from "../controllers/notificationController.js";

const router = Router();
router.use(requireAuth);

router.get("/", asyncHandler(notificationController.listNotificationsHandler));
router.patch("/:id/read", asyncHandler(notificationController.markReadHandler));
router.post("/read-all", asyncHandler(notificationController.markAllReadHandler));

export default router;
