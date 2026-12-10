import { Request, Response } from "express";
import { UnauthorizedError } from "../../shared/errors";
import { alertsService } from "./alerts.service";

export const alertsController = {
  async list(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await alertsService.listAlerts(req.user.id);
    res.status(200).json(result);
  },

  async markRead(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const result = await alertsService.markAsRead(
      req.user.id,
      req.params.id as string,
    );
    res.status(200).json(result);
  },
};
