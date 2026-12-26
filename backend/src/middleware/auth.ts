import type { RequestHandler } from "express"
import type { User } from "@krikbuzz/shared"
import type { AuthService } from "../modules/auth/auth.service.js"

export function requireUser(auth: AuthService, role?: User["role"]): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer ([^\s]+)$/i.exec(req.get("Authorization") ?? "")?.[1]
    const session = token && await auth.authenticate(token)
    if (!session) {
      res.set("WWW-Authenticate", "Bearer").status(401).json({ error: "Please sign in again." })
      return
    }
    if (role && session.user.role !== role) {
      res.status(403).json({ error: "Insufficient permissions." })
      return
    }
    res.locals.user = session.user
    next()
  }
}

export function optionalUser(auth: AuthService): RequestHandler {
  const verify = requireUser(auth)
  return (req, res, next) => req.get("Authorization") === undefined ? next() : verify(req, res, next)
}
