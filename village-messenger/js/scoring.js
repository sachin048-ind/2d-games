// scoring.js — route-efficiency scoring.

import { GRADES, SCORE, STARS } from './config.js';

export function gradeFor(efficiency) {
  return GRADES.find((g) => efficiency >= g.min - 1e-9) ?? GRADES[GRADES.length - 1];
}

/**
 * Final level score:
 *   delivery points (+100 per letter, earned live during play)
 * + trip route bonuses (+150 perfect / +75 good per trip, earned live)
 * + efficiency bonus (1000 × par / steps; 1.0 = perfect route)
 * + time-left bonus on timed levels (+10 per second left)
 * + Safe Delivery bonus (+200) on levels with lives when none were lost
 * − 50 per hazard hit
 */
export function evaluateRun({
  steps, par, elapsed, timeLimit, bites,
  deliveryScore = 0, tripBonus = 0, tripEfficiency = null, tripCount = 0, deliveries = 0,
  safeDelivery = false,
}) {
  const efficiency = steps > 0 ? Math.min(1, par / steps) : 1;
  const g = gradeFor(efficiency);
  const efficiencyBonus = Math.round(efficiency * SCORE.EFFICIENCY_MAX);
  const timeLeft = timeLimit ? Math.max(0, timeLimit - elapsed) : 0;
  const timeBonus = Math.round(Math.floor(timeLeft) * SCORE.TIME_BONUS_PER_SEC);
  const bitePenalty = bites * SCORE.BITE_PENALTY;
  const safeBonus = safeDelivery ? SCORE.SAFE_DELIVERY : 0;
  const score = Math.max(0, deliveryScore + tripBonus + efficiencyBonus + timeBonus + safeBonus - bitePenalty);
  return {
    steps, par, efficiency, grade: g.grade, gradeLabel: g.label, elapsed, bites,
    timeLimit, timeLeft, deliveries,
    deliveryScore, tripBonus, tripEfficiency, tripCount, efficiencyBonus, timeBonus, safeBonus, bitePenalty, score,
  };
}

/**
 * 1–3 stars for a finished run. Each level contributes
 *   EFFICIENCY_WEIGHT × efficiency + (1 − EFFICIENCY_WEIGHT) × share of time left
 * (untimed levels count as full time). The average decides the stars.
 */
export function starRating(results) {
  const list = results.filter(Boolean);
  if (!list.length) return 1;
  const w = STARS.EFFICIENCY_WEIGHT;
  const avg = list.reduce((sum, r) => {
    const timeShare = r.timeLimit ? r.timeLeft / r.timeLimit : 1;
    return sum + w * r.efficiency + (1 - w) * timeShare;
  }, 0) / list.length;
  return avg >= STARS.THREE ? 3 : avg >= STARS.TWO ? 2 : 1;
}
