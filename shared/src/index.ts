import { z } from "zod"

export const healthSchema = z.strictObject({ status: z.literal("ok") })
export type HealthResponse = z.infer<typeof healthSchema>
