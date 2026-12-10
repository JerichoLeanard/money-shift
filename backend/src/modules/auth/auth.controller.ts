import { Request, Response } from "express";
import { UnauthorizedError } from "../../shared/errors";
import { authService } from "./auth.service";
import { LoginInput, RegisterInput, UpdateCurrencyInput } from "./auth.schema";

export const authController = {
  async register(req: Request, res: Response): Promise<void> {
    const result = await authService.register(req.body as RegisterInput);
    res.status(201).json(result);
  },

  async login(req: Request, res: Response): Promise<void> {
    const result = await authService.login(req.body as LoginInput);
    res.status(200).json(result);
  },

  async me(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError();
    }
    const result = await authService.getCurrentUser(req.user.id);
    res.status(200).json(result);
  },
  async updateCurrency(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      throw new UnauthorizedError();
    }
    const { currencyCode } = req.body as UpdateCurrencyInput;
    const result = await authService.updateCurrency(req.user.id, currencyCode);
    res.status(200).json(result);
  },
};
