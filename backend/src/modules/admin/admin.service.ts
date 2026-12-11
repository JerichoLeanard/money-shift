import { NotFoundError, ValidationError } from "../../shared/errors";
import { adminRepository } from "./admin.repository";

export const adminService = {
  async getDashboard() {
    const [stats, users] = await Promise.all([
      adminRepository.getSystemStats(),
      adminRepository.listUsers(),
    ]);
    return { stats, users };
  },

  async setUserStatus(
    adminId: string,
    targetUserId: string,
    isActive: boolean,
  ) {
    if (adminId === targetUserId && !isActive) {
      throw new ValidationError(
        "You cannot suspend your own administrator account.",
      );
    }

    const updated = await adminRepository.updateUserStatus(
      targetUserId,
      isActive,
    );
    if (!updated) {
      throw new NotFoundError("Target user not found");
    }
    return { user: updated };
  },
};
