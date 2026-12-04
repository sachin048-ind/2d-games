// scoring.js — route-efficiency scoring.

import { GRADES, SCORE } from './config.js';

export function gradeFor(efficiency) {
  return GRADES.find((g) => efficiency >= g.min - 1e-9) ?? GRADES[GRADES.length - 1];
}

/**
 * Final level score:
 *   delivery points (+100 per letter, earned live during play)
 * + trip route bonuses (+150 perfect / +75 good per trip, earned live)
 * + efficiency bonus (1000 × par / steps; 1.0 = perfect route)
 * + time bonus on timed levels (5 per second left)
 * − 50 per dog bite
 */
export function evaluateRun({
  steps, par, elapsed, timeLimit, bites,
  deliveryScore = 0, tripBonus = 0, tripEfficiency = null, tripCount = 0,
}) {
  const efficiency = steps > 0 ? Math.min(1, par / steps) : 1;
  const g = gradeFor(efficiency);
  const efficiencyBonus = Math.round(efficiency * SCORE.EFFICIENCY_MAX);
  const timeBonus = timeLimit ? Math.max(0, Math.round((timeLimit - elapsed) * SCORE.TIME_BONUS_PER_SEC)) : 0;
  const bitePenalty = bites * SCORE.BITE_PENALTY;
  const score = Math.max(0, deliveryScore + tripBonus + efficiencyBonus + timeBonus - bitePenalty);
  return {
    steps, par, efficiency, grade: g.grade, gradeLabel: g.label, elapsed, bites,
    deliveryScore, tripBonus, tripEfficiency, tripCount, efficiencyBonus, timeBonus, bitePenalty, score,
  };
}
