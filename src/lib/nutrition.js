// Nutrition math. Food values are per 100 g.
const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;

export function valuesFor(food, grams) {
  const f = grams / 100;
  return {
    kcal: Math.round((food.kcal || 0) * f),
    carbs: r1((food.carbs || 0) * f),
    protein: r1((food.protein || 0) * f),
    fat: r1((food.fat || 0) * f),
    salt: r2((food.salt || 0) * f),
  };
}

export function sumValues(list) {
  const t = { kcal: 0, carbs: 0, protein: 0, fat: 0, salt: 0 };
  for (const v of list) {
    t.kcal += v.kcal || 0;
    t.carbs += v.carbs || 0;
    t.protein += v.protein || 0;
    t.fat += v.fat || 0;
    t.salt += v.salt || 0;
  }
  return { kcal: Math.round(t.kcal), carbs: r1(t.carbs), protein: r1(t.protein), fat: r1(t.fat), salt: r2(t.salt) };
}

export function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
