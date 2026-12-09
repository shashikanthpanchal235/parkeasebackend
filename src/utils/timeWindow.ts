import { AppError } from "./AppError.js";

export interface TimeWindowInput {
  startTime?: string;
  endTime?: string;
  date?: string;
  entryTime?: string;
  exitTime?: string;
}

export function parseTimeWindow(input: TimeWindowInput): {
  startTime: Date;
  endTime: Date;
} {
  if (input.startTime && input.endTime) {
    const startTime = new Date(input.startTime);
    const endTime = new Date(input.endTime);
    if (Number.isNaN(startTime.getTime()) || Number.isNaN(endTime.getTime())) {
      throw new AppError("Invalid startTime or endTime format", 400, "INVALID_TIME_RANGE");
    }
    if (endTime <= startTime) {
      throw new AppError("Exit time must be after entry time", 400, "INVALID_TIME_RANGE");
    }
    return { startTime, endTime };
  }

  const todayIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const dateStr = input.date || todayIst;
  const entryStr = input.entryTime || "10:00";
  const exitStr = input.exitTime || "13:00";

  const startTime = new Date(`${dateStr}T${entryStr}:00+05:30`);
  let endTime = new Date(`${dateStr}T${exitStr}:00+05:30`);

  if (Number.isNaN(startTime.getTime()) || Number.isNaN(endTime.getTime())) {
    throw new AppError("Invalid date, entryTime, or exitTime", 400, "INVALID_TIME_RANGE");
  }

  if (endTime <= startTime) {
    // Allow overnight parking when exit time is earlier than entry time
    endTime = new Date(endTime.getTime() + 24 * 60 * 60 * 1000);
  }

  return { startTime, endTime };
}
