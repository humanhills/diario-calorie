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

  if (goal.type !== 'lose' || !(goal.kg > 0)) {
    return { bmr, tdee, target: Math.max(tdee, floor), protein: Math.round(weight * PROTEIN_PER_KG), ratePerWeek: 0, deficit: 0, reachDate: null, floor, flooredAt: false, warnings };
  }

  const protein = Math.round(Math.max(weight - goal.kg, 0) * PROTEIN_PER_KG);
  let rate;
  if (goal.by) {
    const days = daysBetween(todayKey, goal.by);
    if (days <= 0) {
      warnings.push('date-past');
      return { bmr, tdee, target: tdee, protein, ratePerWeek: 0, deficit: 0, reachDate: null, floor, flooredAt: false, warnings };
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
  return { bmr, tdee, target, protein, ratePerWeek: Math.round(realRate * 100) / 100, deficit: tdee - target, reachDate, floor, flooredAt, warnings };
}
