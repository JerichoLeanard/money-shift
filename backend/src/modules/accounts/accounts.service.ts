import { NotFoundError } from "../../shared/errors";
import { accountsRepository } from "./accounts.repository";
import { CreateAccountInput, UpdateAccountInput } from "./accounts.schema";

export const accountsService = {
  async listAccounts(userId: string) {
    const accounts = await accountsRepository.listByUser(userId);
    const liquidBalanceMinor = accounts
      .filter((acc) => acc.is_liquid)
      .reduce((sum, acc) => sum + acc.current_balance_minor, 0);

    return { accounts, liquidBalanceMinor };
  },

  async createAccount(userId: string, input: CreateAccountInput) {
    // Credit accounts default to non-liquid unless explicitly marked liquid
    const defaultIsLiquid = input.type !== "CREDIT";
    const account = await accountsRepository.create({
      userId,
      name: input.name,
      type: input.type,
      openingBalanceMinor: input.openingBalanceMinor,
      isLiquid: input.isLiquid ?? defaultIsLiquid,
    });
    return { account };
  },

  async updateAccount(
    userId: string,
    accountId: string,
    input: UpdateAccountInput,
  ) {
    const account = await accountsRepository.update({
      id: accountId,
      userId,
      name: input.name,
      isLiquid: input.isLiquid,
    });
    if (!account) {
      throw new NotFoundError("Account not found");
    }
    return { account };
  },
};
