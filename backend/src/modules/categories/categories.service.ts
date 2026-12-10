import { ConflictError, NotFoundError } from "../../shared/errors";
import {
  isPgForeignKeyViolation,
  isPgUniqueViolation,
} from "../../shared/pgErrors";
import { categoriesRepository } from "./categories.repository";
import { CreateCategoryInput, CreateRuleInput } from "./categories.schema";

export const categoriesService = {
  async listCategories(userId: string) {
    const categories = await categoriesRepository.listCategoriesByUser(userId);
    return { categories };
  },

  async createCategory(userId: string, input: CreateCategoryInput) {
    try {
      const category = await categoriesRepository.createCategory({
        userId,
        name: input.name,
        kind: input.kind,
        spendingClass: input.spendingClass,
      });
      return { category };
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        throw new ConflictError(
          `Category '${input.name}' (${input.kind}) already exists`,
        );
      }
      throw err;
    }
  },

  async deleteCategory(userId: string, categoryId: string) {
    try {
      const deleted = await categoriesRepository.deleteCategory(
        categoryId,
        userId,
      );
      if (!deleted) {
        throw new NotFoundError("Category not found");
      }
    } catch (err) {
      if (isPgForeignKeyViolation(err)) {
        throw new ConflictError(
          "Cannot delete category while transactions or recurring rules reference it",
        );
      }
      throw err;
    }
  },

  async listRules(userId: string) {
    const rules = await categoriesRepository.listRulesByUser(userId);
    return { rules };
  },

  async createRule(userId: string, input: CreateRuleInput) {
    // Verify target category exists and belongs to the authenticated user (prevents IDOR)
    const category = await categoriesRepository.findCategoryByIdAndUser(
      input.categoryId,
      userId,
    );
    if (!category) {
      throw new NotFoundError("Target category not found");
    }

    try {
      const rule = await categoriesRepository.createRule({
        userId,
        matchKeyword: input.matchKeyword,
        categoryId: input.categoryId,
        priority: input.priority,
      });
      return { rule };
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        throw new ConflictError(
          `A rule for keyword '${input.matchKeyword}' already exists`,
        );
      }
      throw err;
    }
  },

  async deleteRule(userId: string, ruleId: string) {
    const deleted = await categoriesRepository.deleteRule(ruleId, userId);
    if (!deleted) {
      throw new NotFoundError("Categorization rule not found");
    }
  },
};
