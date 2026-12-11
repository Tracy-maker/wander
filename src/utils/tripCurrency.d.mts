export function currencyDecimals(currency: string): number;
import type { ExpenseCategory } from './tripPlan.mjs';
export const EXPENSE_TYPES: Record<ExpenseCategory, string[]>;
export function expenseTypeName(category: ExpenseCategory, detail: string): string;
export function currencyForCountry(country: unknown): string | null;
