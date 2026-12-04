// scoring.js — route-efficiency scoring.

import { GRADES } from './config.js';

export function gradeFor(efficiency) {
  return GRADES.find((g) => efficiency >= g.min - 1e-9) ?? GRADES[GRADES.length - 1];
}

/**
 * efficiency = par / steps (1.0 = perfect). Score rewards efficiency first,
 * then leftover time on timed levels, minus a penalty per bite.
 */
export function evaluateRun({ steps, par, elapsed, timeLimit, bites }) {
  const efficiency = steps > 0 ? Math.min(1, par / steps) : 1;
  const g = gradeFor(efficiency);
  const timeBonus = timeLimit ? Math.max(0, Math.round((timeLimit - elapsed) * 5)) : 0;
  const score = Math.max(0, Math.round(efficiency * 1000) + timeBonus - bites * 50);
  return { steps, par, efficiency, grade: g.grade, gradeLabel: g.label, elapsed, bites, timeBonus, score };
}
