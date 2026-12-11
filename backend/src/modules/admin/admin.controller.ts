import { Request, Response } from "express";
import { UnauthorizedError } from "../../shared/errors";
import { UpdateUserStatusInput } from "./admin.schema";
import { adminService } from "./admin.service";

export const adminController = {
  async dashboard(_req: Request, res: Response): Promise<void> {
    const data = await adminService.getDashboard();
    res.status(200).json(data);
  },

  async updateUserStatus(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new UnauthorizedError();
    const { isActive } = req.body as UpdateUserStatusInput;
    const result = await adminService.setUserStatus(
      req.user.id,
      req.params.id as string,
      isActive,
    );
    res.status(200).json(result);
  },
};
