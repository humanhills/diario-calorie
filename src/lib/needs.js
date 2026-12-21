// Calorie and protein needs (Mifflin-St Jeor).
import { addDays, daysBetween } from './format.js';

export const ACTIVITY = [
  { level: 1, factor: 1.2, label: 'Sedentario', desc: 'Lavoro seduto, niente sport' },
  { level: 2, factor: 1.375, label: 'Poco attivo', desc: 'Sport leggero 1-3 volte a settimana' },
  { level: 3, factor: 1.55, label: 'Moderatamente attivo', desc: 'Sport 3-5 volte a settimana' },
  { level: 4, factor: 1.725, label: 'Molto attivo', desc: 'Sport intenso 6-7 volte a settimana' },
  { level: 5, factor: 1.9, label: 'Estremamente attivo', desc: 'Lavoro fisico e allenamento quotidiano' },
];
export const RATES = [0.25, 0.5, 0.75];
export const GAIN_RATES = [0.25, 0.5];
const GAIN_MAX = 0.5;
const SALT_MAX = 5;
const r1 = (n) => Math.round(n * 10) / 10;

// Daily limits: protein goal, carbs at most 55% and fat at most 35% of the target, salt at most 5 g.
export function dayLimits(needs) {
  return {
    protein: needs.protein,
    carbsMax: Math.round((0.55 * needs.target) / 4),
    fatMax: Math.round((0.35 * needs.target) / 9),
    saltMax: SALT_MAX,
  };
}
const KCAL_PER_KG = 7700;
const PROTEIN_PER_KG = 1.5;

export function floorFor(sex) {
  return sex === 'F' ? 1200 : 1500;
}

export function computeNeeds(profile, todayKey) {
  const { sex, age, height, weight, activity, goal = { type: 'maintain' } } = profile;
  const rawBmr = 10 * weight + 6.25 * height - 5 * age + (sex === 'F' ? -161 : 5);
  const factor = ACTIVITY.find((a) => a.level === activity)?.factor ?? 1.2;
  const bmr = Math.round(rawBmr);
  const tdee = Math.round(rawBmr * factor);
  const floor = floorFor(sex);
  const warnings = [];

  if (goal.type === 'gain' && goal.kg > 0) return gainNeeds({ bmr, tdee, floor, weight, goal, todayKey, warnings });
  if (goal.type !== 'lose' || !(goal.kg > 0)) {
    return { bmr, tdee, target: Math.max(tdee, floor), protein: Math.round(weight * PROTEIN_PER_KG), targetWeight: weight, ratePerWeek: 0, deficit: 0, surplus: 0, reachDate: null, floor, flooredAt: false, warnings };
  }

  const targetWeight = r1(Math.max(weight - goal.kg, 0));
  const protein = Math.round(targetWeight * PROTEIN_PER_KG);
  let rate;
  if (goal.by) {
    const days = daysBetween(todayKey, goal.by);
    if (days <= 0) {
      warnings.push('date-past');
      return { bmr, tdee, target: tdee, protein, targetWeight, ratePerWeek: 0, deficit: 0, surplus: 0, reachDate: null, floor, flooredAt: false, warnings };
    }
    rate = goal.kg / (days / 7);
    if (rate > 1) warnings.push('too-fast');
  } else {
    rate = goal.rate ?? 0.5;
  }

  const deficit = Math.round((rate * KCAL_PER_KG) / 7);
  let target = tdee - deficit;
  let flooredAt = false;
  if (target < floor) {
    target = floor;
    flooredAt = true;
    warnings.push('floor');
  }
  const realRate = ((tdee - target) * 7) / KCAL_PER_KG;
  let reachDate = null;
  if (realRate > 0) {
    reachDate = !flooredAt && goal.by ? goal.by : addDays(todayKey, Math.ceil((goal.kg / realRate) * 7));
  }
  return { bmr, tdee, target, protein, targetWeight, ratePerWeek: Math.round(realRate * 100) / 100, deficit: tdee - target, surplus: 0, reachDate, floor, flooredAt, warnings };
}

function gainNeeds({ bmr, tdee, floor, weight, goal, todayKey, warnings }) {
  const targetWeight = r1(weight + goal.kg);
  const protein = Math.round(targetWeight * PROTEIN_PER_KG);
  let rate = goal.rate ?? 0.25;
  let byDate = null;
  if (goal.by) {
    const days = daysBetween(todayKey, goal.by);
    if (days <= 0) {
      warnings.push('date-past');
      return { bmr, tdee, target: Math.max(tdee, floor), protein, targetWeight, ratePerWeek: 0, deficit: 0, surplus: 0, reachDate: null, floor, flooredAt: false, warnings };
    }
    rate = goal.kg / (days / 7);
    if (rate > GAIN_MAX) { warnings.push('too-fast'); rate = GAIN_MAX; } else byDate = goal.by;
  }
  rate = Math.min(rate, GAIN_MAX);
  const surplus = Math.round((rate * KCAL_PER_KG) / 7);
  const reachDate = byDate || addDays(todayKey, Math.ceil((goal.kg / rate) * 7));
  return { bmr, tdee, target: Math.max(tdee + surplus, floor), protein, targetWeight, ratePerWeek: Math.round(rate * 100) / 100, deficit: 0, surplus, reachDate, floor, flooredAt: false, warnings };
}
