import { Flag } from '@/components/Flag';
import { countryName, formatPhoneNumber, resolveNumberCountry } from '@/lib/countries';

/**
 * A phone number with the flag of the country stored with it (order.countryCode / provider metadata).
 * The number is never used to guess the country. If no number was allocated yet, a neutral
 * placeholder is shown instead of any flag or number.
 */
export function PhoneNumber({ number, country, size = 16, pendingLabel = 'Pending', bold = false }: {
  number: string | null | undefined;
  country: string | null | undefined;
  size?: number;
  pendingLabel?: string;
  bold?: boolean;
}) {
  if (!number) return <span className="phone-number is-pending">{pendingLabel}</span>;
  const { iso, mismatch } = resolveNumberCountry(number, country);
  const text = formatPhoneNumber(number, iso);
  const name = iso ? countryName(iso) : 'Unknown country';
  return (
    <span className="phone-number" title={mismatch ? `${name} - the number prefix does not match the stored country` : name} data-country={iso ?? 'unknown'}>
      <Flag code={iso} size={size} />
      {bold ? <b>{text}</b> : <span>{text}</span>}
    </span>
  );
}
