import { buckets, type Prediction } from "@krikbuzz/shared"

export function points(runs: number, bucket: Prediction["bucket"]) {
  const actual = runs <= 5 ? 0 : runs <= 10 ? 1 : 2
  const distance = Math.abs(actual - buckets.indexOf(bucket))
  return distance === 0 ? 10 : distance === 1 ? 3 : 0
}
