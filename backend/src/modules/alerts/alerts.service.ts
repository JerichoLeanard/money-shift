import { NotFoundError } from "../../shared/errors";
import { alertsRepository } from "./alerts.repository";

export const alertsService = {
  async listAlerts(userId: string) {
    const alerts = await alertsRepository.listByUser(userId);
    const unreadCount = alerts.filter((a) => !a.is_read).length;
    return { alerts, unreadCount };
  },

  async markAsRead(userId: string, alertId: string) {
    const alert = await alertsRepository.markAsRead(alertId, userId);
    if (!alert) {
      throw new NotFoundError("Alert not found");
    }
    return { alert };
  },
};
