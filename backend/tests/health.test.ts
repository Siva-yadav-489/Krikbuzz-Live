import { healthSchema } from "@krikbuzz/shared"
import request from "supertest"
import { expect, it } from "vitest"
import { createApp } from "../src/app.js"

const clientOrigin = "https://frontend.example"
const app = createApp({ clientOrigin })

it("GET /api/health returns exactly the contest JSON without cloud credentials", async () => {
  const response = await request(app).get("/api/health").expect(200).expect("Content-Type", /json/)
  expect(response.body).toStrictEqual({ status: "ok" })
  expect(healthSchema.parse(response.body)).toStrictEqual(response.body)
})

it("the shared contract rejects extra fields and incorrect status values", () => {
  expect(healthSchema.safeParse({ status: "ok", version: 1 }).success).toBe(false)
  expect(healthSchema.safeParse({ status: "offline" }).success).toBe(false)
})

it("allows the configured frontend origin to read health across origins", async () => {
  await request(app).get("/api/health").set("Origin", clientOrigin)
    .expect("Access-Control-Allow-Origin", clientOrigin)
  const other = await request(app).get("/api/health").set("Origin", "https://other.example")
  expect(other.headers["access-control-allow-origin"]).toBeUndefined()
})
