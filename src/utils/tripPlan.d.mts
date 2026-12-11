export type PlaceKind = 'food' | 'attraction' | 'event';
export type Admission = 'free' | 'paid' | 'unknown';
export type ExpenseCategory = 'Food' | 'Tickets' | 'Transport' | 'Accommodation' | 'Other';
export interface SavedPlace {
  id: string;
  kind: PlaceKind;
  name: string;
  address: string;
  url: string | null;
  latitude: number | null;
  longitude: number | null;
  admission: Admission;
  start: string | null;
  end: string | null;
}
export interface Expense {
  id: string;
  name: string;
  amount: number;
  day: string;
  category: ExpenseCategory;
  currency: string;
}
export interface TripState {
  saved: SavedPlace[];
  days: Record<string, string[]>;
  currency: string;
  currencyManual?: boolean;
  budget: number;
  budgets: Record<string, number>;
  expenses: Expense[];
}
export const STORAGE: 'wanderwhiz.trip.v1';
export const CURRENCIES: string[];
export function emptyTrip(): TripState;
export function sanitizeTrip(value: unknown): TripState;
export function toggleSaved(state: TripState, item: SavedPlace): TripState;
export function minorUnits(value: unknown, currency?: string): number | null;
export function amountError(value: unknown, currency: string, allowZero?: boolean): string;
export const CATEGORIES: ExpenseCategory[];
export const CATEGORY_ICONS: Record<ExpenseCategory, string>;
export function localDay(date?: Date): string;
export function validDay(day: unknown): day is string;
export function monthCells(month: string): (string | null)[];
export function shiftMonth(month: string, delta: number): string;
export function shiftDay(day: string, delta: number): string;
export function spendingByDay(trip: TripState): Record<string, Record<string, number>>;
export function spendingForMonth(trip: TripState, month: string): Record<string, number>;
export function dailyCategories(trip: TripState): Record<string, { category: ExpenseCategory; currency: string; amount: number }[]>;
export function money(amount: number, currency: string): string;
export function amountText(amount: number, currency: string): string;
export function budgetFor(trip: TripState, currency: string): number;
export function totalSpent(trip: TripState, currency?: string): number;
export function removeSaved(trip: TripState, id: string): TripState;
export function changeTripCurrency(trip: TripState, currency: string): TripState;
export function setCurrencyBudget(trip: TripState, currency: string, amount: number | null): TripState;
