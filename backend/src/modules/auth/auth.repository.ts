import { eq, sql } from "drizzle-orm"
import type { openDatabase } from "../../db/index.js"
import { users } from "../../db/schema.js"

type Database = ReturnType<typeof openDatabase>["db"]
type NewUser = Pick<typeof users.$inferInsert, "name" | "email" | "passwordHash">
const publicColumns = { id: users.id, email: users.email, name: users.name, role: users.role }

export function userRepository(db: Database) {
  return {
    async create({ name, email, passwordHash }: NewUser) {
      const result = await db.insert(users).values({ name, email, passwordHash })
        .onConflictDoNothing().returning(publicColumns)
      return result.at(0) ?? null
    },
    async findByEmail(email: string) {
      const result = await db.select({ ...publicColumns, passwordHash: users.passwordHash })
        .from(users).where(eq(sql`lower(${users.email})`, email))
      return result.at(0) ?? null
    },
    async findById(id: string) {
      const result = await db.select(publicColumns).from(users).where(eq(users.id, id))
      return result.at(0) ?? null
    },
  }
}

export type UserRepository = ReturnType<typeof userRepository>
