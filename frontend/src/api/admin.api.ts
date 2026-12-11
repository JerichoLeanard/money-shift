import { UserRole } from "./auth.api";
import { apiRequest } from "./client";

export interface AdminSystemStats {
  totalUsers: number;
  activeUsers: number;
  adminUsers: number;
  totalAccounts: number;
  totalTransactions: number;
  activeRecurringRules: number;
  unreadAlerts: number;
  aiInsightsGenerated: number;
}

export interface AdminUserRow {
  id: string;
  email: string;
  role: UserRole;
  currency_code: string;
  is_active: boolean;
  created_at: string;
  account_count: number;
  transaction_count: number;
  active_recurring_count: number;
}

export interface AdminDashboardResponse {
  stats: AdminSystemStats;
  users: AdminUserRow[];
}

export const adminApi = {
  getDashboard(): Promise<AdminDashboardResponse> {
    return apiRequest<AdminDashboardResponse>("/admin/dashboard", {
      method: "GET",
    });
  },

  updateUserStatus(
    userId: string,
    isActive: boolean,
  ): Promise<{
    user: { id: string; email: string; role: UserRole; is_active: boolean };
  }> {
    return apiRequest(`/admin/users/${userId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ isActive }),
    });
  },
};
