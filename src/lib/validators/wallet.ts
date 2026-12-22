import { z } from "zod";

export const tokenPurchaseSchema = z.object({
  packId: z.string().min(1).max(20),
  // İşlemde ayrıca denetlenir: onaysız satın alma başlamaz.
  acceptWaiver: z.boolean(),
});
