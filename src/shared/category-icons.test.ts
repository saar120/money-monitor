import { describe, expect, it } from 'vitest';
import { categoryGlyphColor, categoryIcon } from './category-icons.js';

describe('category marks', () => {
  it('tells apart names that share a word, in both languages', () => {
    expect(categoryIcon('House Expenses')).toBe('sofa');
    expect(categoryIcon('house_expenses')).toBe('sofa');
    expect(categoryIcon('Housing')).toBe('home');
    expect(categoryIcon('Rent')).toBe('home');
    expect(categoryIcon('Cafe & Bar')).toBe('cafe');
    expect(categoryIcon('Public Transport')).toBe('transit');
    expect(categoryIcon('מצרכים')).toBe('cart');
    expect(categoryIcon('Barbecue')).toBeUndefined();
  });

  it('switches to a dark glyph only on light colours', () => {
    expect(categoryGlyphColor('#fde68a')).toBe('#1F2320');
    expect(categoryGlyphColor('#22c55e')).toBe('#FFFFFF');
    expect(categoryGlyphColor('var(--accent)')).toBe('#FFFFFF');
  });
});
