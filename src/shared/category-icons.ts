/** Category pictograms shared by both apps; each platform maps an id to its own icon set. */
// The first match wins, so narrower names come before the words they contain.
const icons = [
  [/grocer|market|מצרכים|מכולת|סופר/i, 'cart'],
  [/restaurant|dining|food|מסעדות|אוכל/i, 'dining'],
  [/cafe|coffee|bar\b|קפה/i, 'cafe'],
  [/fuel|gas\b|דלק/i, 'fuel'],
  [/parking|חניה/i, 'parking'],
  [/transport|תחבורה/i, 'transit'],
  [/vehicle|car\b|רכב/i, 'car'],
  [/house[- _]?expenses|furniture|לבית/i, 'sofa'],
  [/rent\b|housing|mortgage|real[- _]?estate|דיור|שכירות|שכר דירה/i, 'home'],
  [/utilit|bills|חשבונות/i, 'bolt'],
  [/health|medical|pharm|בריאות/i, 'health'],
  [/fitness|wellness|sport|כושר/i, 'fitness'],
  [/cloth|fashion|ביגוד|בגדים/i, 'clothing'],
  [/shopping|קניות/i, 'bag'],
  [/subscription|מנויים/i, 'repeat'],
  [/entertainment|leisure|בידור|פנאי/i, 'ticket'],
  [/travel|flight|vacation|נסיעות|חופשה/i, 'plane'],
  [/education|חינוך|לימודים/i, 'education'],
  [/gift|donation|מתנות|תרומות/i, 'gift'],
  [/insurance|ביטוח/i, 'shield'],
  [/loan|debt|bank|הלוואות/i, 'bank'],
  [/saving|invest|brokerage|pension|hishtalmut|חיסכון|חסכון/i, 'savings'],
  [/services|שירותים/i, 'tools'],
  [/income|salary|הכנסות|משכורת/i, 'wallet'],
  [/transfer|העברות/i, 'transfer'],
  [/pets?\b|חיות/i, 'pet'],
  [/tax|מסים/i, 'receipt'],
  [/fees?\b|עמלות/i, 'percent'],
] as const satisfies readonly (readonly [RegExp, string])[];

export type CategoryIcon = (typeof icons)[number][1];

/** Undefined for a category we have no pictogram for; show its initial instead. */
export function categoryIcon(category: string): CategoryIcon | undefined {
  return icons.find(([pattern]) => pattern.test(category))?.[1];
}

/** Keeps the pictogram legible on whichever colour the category was given. */
export function categoryGlyphColor(color: string): '#FFFFFF' | '#1F2320' {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return '#FFFFFF';
  const [red, green, blue] = [0, 2, 4].map((start) => parseInt(hex.slice(start, start + 2), 16));
  return (red! * 299 + green! * 587 + blue! * 114) / 1000 > 180 ? '#1F2320' : '#FFFFFF';
}
