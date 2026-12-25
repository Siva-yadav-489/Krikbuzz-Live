import { Router } from "express"
import { rateLimit } from "express-rate-limit"
import { loginSchema, signupSchema } from "@krikbuzz/shared"
import { requireUser } from "../../middleware/auth.js"
import type { AuthService } from "./auth.service.js"

export function authRoutes(auth: AuthService) {
  const router = Router()
  const attempts = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 30,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many failed attempts. Try again later." },
  })

  router.post("/signup", attempts, async (req, res) => {
    const input = signupSchema.safeParse(req.body)
    if (!input.success) {
      res.status(400).json({ error: "Check your name, email and password." })
      return
    }
    const session = await auth.signup(input.data)
    if (!session) {
      res.status(409).json({ error: "Email already registered. Try signing in." })
      return
    }
    res.status(201).json(session)
  })

  router.post("/login", attempts, async (req, res) => {
    const input = loginSchema.safeParse(req.body)
    if (!input.success) {
      res.status(400).json({ error: "Enter a valid email and password." })
      return
    }
    const session = await auth.login(input.data)
    if (!session) {
      res.status(401).json({ error: "Incorrect email or password." })
      return
    }
    res.json(session)
  })

  router.get("/me", requireUser(auth), (_req, res) => {
    res.json({ user: res.locals.user })
  })
  return router
}
