// One innings at a time. The match-wide cursor continues across innings and demo loops.
export function startInnings(lastSeq = 0) {
  return { lastSeq, runs: 0, wickets: 0, legalBalls: 0 }
}

type Innings = ReturnType<typeof startInnings>

// Each count includes all runs of that kind, including the wide or no-ball penalty.
type Delivery = {
  seq: number
  batRuns: number
  wides: number
  noBalls: number
  byes: number
  legByes: number
  wicket: boolean
}

export function applyDelivery(score: Innings, ball: Delivery): Innings {
  if (ball.seq !== score.lastSeq + 1) {
    throw new Error(`Expected delivery ${score.lastSeq + 1}, got ${ball.seq}`)
  }
  const runs = [ball.batRuns, ball.wides, ball.noBalls, ball.byes, ball.legByes]
  if (runs.some(count => !Number.isSafeInteger(count) || count < 0)) {
    throw new Error("Run counts must be non-negative integers")
  }
  if ((ball.wides && (ball.noBalls || ball.batRuns || ball.byes || ball.legByes)) ||
      (ball.byes && ball.legByes) || (ball.batRuns && (ball.byes || ball.legByes))) {
    throw new Error("Conflicting delivery extras")
  }
  return {
    lastSeq: ball.seq,
    runs: runs.reduce((total, count) => total + count, score.runs),
    wickets: score.wickets + Number(ball.wicket),
    legalBalls: score.legalBalls + Number(!ball.wides && !ball.noBalls),
  }
}

export function scorecard(score: Innings) {
  const { legalBalls, runs } = score
  return {
    ...score,
    overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
    runRate: legalBalls ? Number((runs * 6 / legalBalls).toFixed(2)) : null,
  }
}
