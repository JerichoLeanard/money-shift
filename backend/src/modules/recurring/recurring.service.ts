import { pool } from "../../config/db";
import { normalizeMerchant } from "../../domain/autoCategorize";
import { generateOccurrencesInRange } from "../../domain/recurrenceCalculator";
import { NotFoundError, ValidationError } from "../../shared/errors";
import { accountsRepository } from "../accounts/accounts.repository";
import { categoriesRepository } from "../categories/categories.repository";
import { transactionsRepository } from "../transactions/transactions.repository";
import { recurringRepository } from "./recurring.repository";
import {
  CreateRecurringRuleInput,
  UpdateRecurringRuleInput,
} from "./recurring.schema";

export const recurringService = {
  async listRules(userId: string) {
    const rules = await recurringRepository.listByUser(userId);
    return { rules };
  },

  async createRule(userId: string, input: CreateRecurringRuleInput) {
    const account = await accountsRepository.findByIdAndUser(
      input.accountId,
      userId,
    );
    if (!account) {
      throw new NotFoundError("Account not found");
    }

    const category = await categoriesRepository.findCategoryByIdAndUser(
      input.categoryId,
      userId,
    );
    if (!category) {
      throw new NotFoundError("Category not found");
    }

    if (category.kind !== input.type) {
      throw new ValidationError(
        `Category kind '${category.kind}' does not match recurring rule type '${input.type}'`,
      );
    }

    const rule = await recurringRepository.create({
      userId,
      accountId: input.accountId,
      categoryId: input.categoryId,
      type: input.type,
      amountMinor: input.amountMinor,
      description: input.description,
      cadence: input.cadence,
      anchorDay: input.anchorDay,
      startDate: input.startDate,
      endDate: input.endDate,
    });

    return { rule };
  },

  async updateRule(
    userId: string,
    ruleId: string,
    input: UpdateRecurringRuleInput,
  ) {
    const existing = await recurringRepository.findByIdAndUser(ruleId, userId);
    if (!existing) {
      throw new NotFoundError("Recurring rule not found");
    }

    const hasEndDate = input.endDate !== undefined;
    if (
      typeof input.endDate === "string" &&
      input.endDate < existing.start_date
    ) {
      throw new ValidationError(
        "endDate must be on or after the rule's startDate",
      );
    }

    const rule = await recurringRepository.update({
      id: ruleId,
      userId,
      amountMinor: input.amountMinor,
      description: input.description,
      anchorDay: input.anchorDay,
      hasEndDate,
      endDate: input.endDate,
      isActive: input.isActive,
    });

    if (!rule) {
      throw new NotFoundError("Recurring rule not found");
    }

    return { rule };
  },

  async deleteRule(userId: string, ruleId: string): Promise<void> {
    const deleted = await recurringRepository.delete(ruleId, userId);
    if (!deleted) {
      throw new NotFoundError("Recurring rule not found");
    }
  },

  async materializeDue(userId: string, upToDateInput?: string) {
    const upToDate = upToDateInput ?? new Date().toISOString().slice(0, 10);
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const activeRules = await recurringRepository.listActiveByUser(
        client,
        userId,
      );

      const pending: {
        rule: (typeof activeRules)[number];
        occurrenceDate: string;
      }[] = [];
      for (const rule of activeRules) {
        const dates = generateOccurrencesInRange(
          {
            cadence: rule.cadence,
            anchorDay: rule.anchor_day,
            startDate: rule.start_date,
            endDate: rule.end_date,
            isActive: rule.is_active,
          },
          rule.start_date,
          upToDate,
        );
        for (const occurrenceDate of dates) {
          pending.push({ rule, occurrenceDate });
        }
      }

      if (pending.length === 0) {
        await client.query("COMMIT");
        return {
          upToDate,
          materialized: 0,
          skippedExisting: 0,
          updatedAccounts: [],
        };
      }

      // Lock all affected accounts in ascending UUID order before inserting or adjusting balances
      const affectedAccountIds = pending.map((item) => item.rule.account_id);
      const lockedAccounts = await transactionsRepository.lockAccountsForUpdate(
        client,
        userId,
        affectedAccountIds,
      );

      let materialized = 0;
      let skippedExisting = 0;
      const deltaByAccount = new Map<string, number>();

      for (const { rule, occurrenceDate } of pending) {
        const inserted = await recurringRepository.insertRecurringTransaction(
          client,
          {
            userId,
            accountId: rule.account_id,
            categoryId: rule.category_id,
            type: rule.type,
            amountMinor: rule.amount_minor,
            merchantRaw: rule.description,
            merchantNormalized: normalizeMerchant(rule.description),
            recurringRuleId: rule.id,
            occurrenceDate,
          },
        );

        if (inserted) {
          materialized += 1;
          const delta =
            rule.type === "INCOME" ? rule.amount_minor : -rule.amount_minor;
          deltaByAccount.set(
            rule.account_id,
            (deltaByAccount.get(rule.account_id) ?? 0) + delta,
          );
        } else {
          skippedExisting += 1;
        }
      }

      const updatedAccounts: {
        accountId: string;
        name: string;
        currentBalanceMinor: number;
      }[] = [];
      for (const acc of lockedAccounts) {
        const delta = deltaByAccount.get(acc.id) ?? 0;
        if (delta !== 0) {
          const currentBalanceMinor =
            await transactionsRepository.adjustAccountBalance(
              client,
              acc.id,
              delta,
            );
          updatedAccounts.push({
            accountId: acc.id,
            name: acc.name,
            currentBalanceMinor,
          });
        }
      }

      await client.query("COMMIT");
      return { upToDate, materialized, skippedExisting, updatedAccounts };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },
};
