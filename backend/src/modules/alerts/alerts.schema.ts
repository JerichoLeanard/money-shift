import { z } from "zod";

export const alertIdParamSchema = z.object({
  id: z.string().uuid("Invalid alert ID format"),
});
