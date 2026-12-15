export {
  formatDateDDMMYYYY,
  formatTimeFromISO,
  getLocalTodayISO as getTodayISO,
  parseDDMMYYYYToISO,
  shiftLocalDaysISO,
} from '../../../shared/dateUtils.ts';

export function formatCurrency(amount: number, symbol = '₹'): string {
  const value = Number.isFinite(amount) ? amount : 0;
  return `${symbol}${value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
