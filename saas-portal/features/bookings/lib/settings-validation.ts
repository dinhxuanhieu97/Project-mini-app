import { BookingSettingsInput } from '@saas/schema';
import type { T } from '../../../lib/i18n/messages';

const HELPED = ['openDays', 'openTime', 'closeTime', 'stepMinutes', 'leadMinutes', 'maxDaysAhead', 'capacity', 'reminderMinutes'] as const;

/** Share API constraints; show only the field that was blurred (or all on submit) in the form. */
export function bookingSettingsErrors(input: unknown, t: T<'bookings'>): Record<string, string> {
  const result = BookingSettingsInput.safeParse(input);
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map(issue => {
    const path = issue.path.join('.');
    const known = HELPED.find((name) => name === path);
    return [path, t(`settingError.${path.endsWith('.name') ? 'staffName' : known ?? 'other'}`)];
  }));
}
