import type { InferSelectModel } from 'drizzle-orm';
import type { categories } from '../../db/schema.js';

export type Category = InferSelectModel<typeof categories>;

export interface CategoriesResponse {
  categories: Category[];
}
