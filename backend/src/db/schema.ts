import { pgSchema } from "drizzle-orm/pg-core"

// Keep application tables separate from Supabase's default public schema.
export const krikbuzz = pgSchema("krikbuzz")
