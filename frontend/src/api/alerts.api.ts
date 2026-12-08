import { apiRequest } from "./client";

export type AlertType =
  | "BUDGET_WARNING"
  | "BUDGET_EXCEEDED"
  | "NEGATIVE_RUNWAY"
  | "SYSTEM";

export type AlertSeverity = "INFO" | "WARNING" | "CRITICAL";

export interface AlertDto {
  id: string;
  type: AlertType;
  severity: AlertSeverity;
  message: string;
  context_key: string;
  is_read: boolean;
  created_at: string;
}

export interface ListAlertsResponse {
  alerts: AlertDto[];
  unreadCount: number;
}

export interface AlertEnvelopeResponse {
  alert: AlertDto;
}

export const alertsApi = {
  list(): Promise<ListAlertsResponse> {
    return apiRequest<ListAlertsResponse>("/alerts", {
      method: "GET",
    });
  },
  
  markAsRead(id: string): Promise<AlertEnvelopeResponse> {
    return apiRequest<AlertEnvelopeResponse>(`/alerts/${id}/read`, {
      method: "PATCH",
    });
  },
};
