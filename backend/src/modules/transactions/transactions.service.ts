import crypto from "node:crypto";
import { pool } from "../../config/db";
import {
  matchCategoryByKeyword,
  normalizeMerchant,
} from "../../domain/autoCategorize";
import { parseBankCsv } from "../../domain/csvImport";
import { NotFoundError, ValidationError } from "../../shared/errors";
import { transactionsRepository } from "./transactions.repository";
import {
  CreateTransactionInput,
  CreateTransferInput,
  ListTransactionsQuery,
} from "./transactions.schema";

export const transactionsService = {
  async listTransactions(userId: string, query: ListTransactionsQuery) {
    const { transactions, total } = await transactionsRepository.listByUser(
      userId,
      query,
    );
    return {
      transactions,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  },

  async createTransaction(userId: string, input: CreateTransactionInput) {
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const lockedAccounts = await transactionsRepository.lockAccountsForUpdate(
        client,
        userId,
        [input.accountId],
      );
      if (lockedAccounts.length !== 1) {
        throw new NotFoundError("Account not found");
      }

      let resolvedCategoryId = input.categoryId;

      if (resolvedCategoryId) {
        const categoryKind = await transactionsRepository.findCategoryKind(
          client,
          resolvedCategoryId,
          userId,
        );
        if (!categoryKind) {
          throw new NotFoundError("Category not found");
        }
        if (categoryKind !== input.type) {
          throw new ValidationError(
            `Category kind '${categoryKind}' does not match transaction type '${input.type}'`,
          );
        }
      } else {
        // FR-10: Auto-categorize via keyword rules matching this transaction's kind
        const rules = await transactionsRepository.listAutoCategorizationRules(
          client,
          userId,
        );
        const compatibleRules = rules.filter(
          (r) => r.categoryKind === input.type,
        );
        resolvedCategoryId = matchCategoryByKeyword(
          input.merchantRaw,
          compatibleRules,
        );
      }

      const transaction = await transactionsRepository.insertTransaction(
        client,
        {
          userId,
          accountId: input.accountId,
          categoryId: resolvedCategoryId,
          type: input.type,
          amountMinor: input.amountMinor,
          merchantRaw: input.merchantRaw,
          merchantNormalized: normalizeMerchant(input.merchantRaw),
          occurredOn: input.occurredOn,
        },
      );

      const deltaMinor =
        input.type === "INCOME" ? input.amountMinor : -input.amountMinor;
      const accountBalanceMinor =
        await transactionsRepository.adjustAccountBalance(
          client,
          input.accountId,
          deltaMinor,
        );

      await client.query("COMMIT");
      return { transaction, accountBalanceMinor };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  async createTransfer(userId: string, input: CreateTransferInput) {
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      // Lock both accounts in deterministic ascending UUID order to prevent deadlocks
      const lockedAccounts = await transactionsRepository.lockAccountsForUpdate(
        client,
        userId,
        [input.fromAccountId, input.toAccountId],
      );

      if (lockedAccounts.length !== 2) {
        throw new NotFoundError("One or both accounts were not found");
      }

      const fromAcc = lockedAccounts.find((a) => a.id === input.fromAccountId)!;
      const toAcc = lockedAccounts.find((a) => a.id === input.toAccountId)!;
      const transferGroupId = crypto.randomUUID();

      const outMerchant = input.note
        ? `Transfer to ${toAcc.name}:${input.note}`
        : `Transfer to ${toAcc.name}`;
      const inMerchant = input.note
        ? `Transfer from ${fromAcc.name}:${input.note}`
        : `Transfer from ${fromAcc.name}`;

      const transferOut = await transactionsRepository.insertTransaction(
        client,
        {
          userId,
          accountId: input.fromAccountId,
          categoryId: null,
          type: "TRANSFER_OUT",
          amountMinor: input.amountMinor,
          transferGroupId,
          merchantRaw: outMerchant,
          merchantNormalized: normalizeMerchant(outMerchant),
          occurredOn: input.occurredOn,
        },
      );

      const transferIn = await transactionsRepository.insertTransaction(
        client,
        {
          userId,
          accountId: input.toAccountId,
          categoryId: null,
          type: "TRANSFER_IN",
          amountMinor: input.amountMinor,
          transferGroupId,
          merchantRaw: inMerchant,
          merchantNormalized: normalizeMerchant(inMerchant),
          occurredOn: input.occurredOn,
        },
      );

      const fromBalanceMinor =
        await transactionsRepository.adjustAccountBalance(
          client,
          input.fromAccountId,
          -input.amountMinor,
        );
      const toBalanceMinor = await transactionsRepository.adjustAccountBalance(
        client,
        input.toAccountId,
        input.amountMinor,
      );

      await client.query("COMMIT");
      return {
        transferGroupId,
        transactions: [transferOut, transferIn],
        balances: {
          fromAccountId: input.fromAccountId,
          fromBalanceMinor,
          toAccountId: input.toAccountId,
          toBalanceMinor,
        },
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  async importCsv(userId: string, accountId: string, csvText: string) {
    // 1. Validate every row before touching PostgreSQL (US-02 AC-3 atomic failure)
    const parsed = parseBankCsv(csvText, accountId);
    if (parsed.errors.length > 0) {
      throw new ValidationError("Invalid CSV row detected", parsed.errors);
    }

    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const lockedAccounts = await transactionsRepository.lockAccountsForUpdate(
        client,
        userId,
        [accountId],
      );
      if (lockedAccounts.length !== 1) {
        throw new NotFoundError("Account not found");
      }

      const rules = await transactionsRepository.listAutoCategorizationRules(
        client,
        userId,
      );
      const incomeRules = rules.filter((r) => r.categoryKind === "INCOME");
      const expenseRules = rules.filter((r) => r.categoryKind === "EXPENSE");

      let imported = 0;
      let skippedDuplicates = 0;
      let netDeltaMinor = 0;

      for (const row of parsed.rows) {
        const compatibleRules =
          row.type === "INCOME" ? incomeRules : expenseRules;
        const categoryId = matchCategoryByKeyword(
          row.merchantRaw,
          compatibleRules,
        );

        const inserted = await transactionsRepository.insertCsvTransaction(
          client,
          {
            userId,
            accountId,
            categoryId,
            type: row.type,
            amountMinor: row.amountMinor,
            merchantRaw: row.merchantRaw,
            merchantNormalized: row.merchantNormalized,
            occurredOn: row.occurredOn,
            dedupeHash: row.dedupeHash,
          },
        );

        if (inserted) {
          imported += 1;
          netDeltaMinor +=
            row.type === "INCOME" ? row.amountMinor : -row.amountMinor;
        } else {
          skippedDuplicates += 1;
        }
      }

      const accountBalanceMinor =
        netDeltaMinor !== 0
          ? await transactionsRepository.adjustAccountBalance(
              client,
              accountId,
              netDeltaMinor,
            )
          : lockedAccounts[0].current_balance_minor;

      await client.query("COMMIT");
      return { imported, skippedDuplicates, accountBalanceMinor };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },

  // HANDS-ON EXERCISE (Step 5.3): Implement atomic deletion & balance reversal below.
  async deleteTransaction(
    userId: string,
    transactionId: string,
  ): Promise<void> {
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const tx = await transactionsRepository.findByIdAndUser(
        client,
        transactionId,
        userId,
      );
      if (!tx) {
        throw new NotFoundError("Transaction not found");
      }

      // If this row is part of a transfer, fetch both legs so neither is orphaned
      const rowsToDelete = tx.transfer_group_id
        ? await transactionsRepository.findByTransferGroup(
            client,
            tx.transfer_group_id,
            userId,
          )
        : [tx];

      // Lock all affected accounts in ascending UUID order before mutating balances
      await transactionsRepository.lockAccountsForUpdate(
        client,
        userId,
        rowsToDelete.map((r) => r.account_id),
      );

      if (tx.transfer_group_id) {
        await transactionsRepository.deleteByTransferGroup(
          client,
          tx.transfer_group_id,
          userId,
        );
      } else {
        await transactionsRepository.deleteById(client, tx.id, userId);
      }

      // Reverse each deleted row's effect on its account balance
      for (const row of rowsToDelete) {
        const reverseDelta =
          row.type === "INCOME" || row.type === "TRANSFER_IN"
            ? -row.amount_minor
            : row.amount_minor;
        await transactionsRepository.adjustAccountBalance(
          client,
          row.account_id,
          reverseDelta,
        );
      }

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },
};
