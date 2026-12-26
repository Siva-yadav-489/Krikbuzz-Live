import { Algorithm, hash, verify } from "@node-rs/argon2"
import { SignJWT, jwtVerify, errors } from "jose"
import type { Login, Signup, User } from "@krikbuzz/shared"
import type { UserRepository } from "./auth.repository.js"

const issuer = "krikbuzz-live"
const audience = "krikbuzz-api"
const hashOptions = { algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 }

export function authService(users: UserRepository, secret: string) {
  const key = new TextEncoder().encode(secret)
  if (key.length < 32) throw new Error("JWT_SECRET must contain at least 32 bytes")

  async function session(user: User) {
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer(issuer).setAudience(audience).setSubject(user.id)
      .setIssuedAt().setExpirationTime("1h").sign(key)
    return { token, user }
  }

  return {
    async signup({ email, name, password }: Signup) {
      const passwordHash = await hash(password, hashOptions)
      const user = await users.create({ email, name, passwordHash })
      return user && session(user)
    },
    async login({ email, password }: Login) {
      const account = await users.findByEmail(email)
      if (!account) {
        // Do comparable password work even when the address is unknown.
        await hash(password, hashOptions)
        return null
      }
      const { passwordHash, ...user } = account
      return await verify(passwordHash, password) ? session(user) : null
    },
    async authenticate(token: string) {
      try {
        const { payload } = await jwtVerify(token, key, {
          algorithms: ["HS256"], issuer, audience, requiredClaims: ["sub", "exp", "iat"],
        })
        if (!payload.sub || !payload.exp) return null
        const user = await users.findById(payload.sub)
        const expiresAt = payload.exp * 1000
        return user && expiresAt > Date.now() ? { user, expiresAt } : null
      } catch (error) {
        if (error instanceof errors.JOSEError) return null
        throw error
      }
    },
  }
}

export type AuthService = ReturnType<typeof authService>
