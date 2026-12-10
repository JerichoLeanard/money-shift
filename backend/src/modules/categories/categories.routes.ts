import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../shared/asyncHandler";
import { categoriesController } from "./categories.controller";
import { createCategorySchema, uuidParamSchema } from "./categories.schema";

export const categoriesRouter = Router();

categoriesRouter.use(requireAuth);

categoriesRouter.get("/", asyncHandler(categoriesController.listCategories));
categoriesRouter.post(
  "/",
  validate(createCategorySchema),
  asyncHandler(categoriesController.createCategory),
);
categoriesRouter.delete(
  "/:id",
  validate(uuidParamSchema, "params"),
  asyncHandler(categoriesController.deleteCategory),
);
