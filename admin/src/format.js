export function formatMoney(ore, { compact = false } = {}) {
  const value = Number(ore) || 0;
  const negative = value < 0;
  const abs = Math.abs(value) / 100;
  const [whole, decimals] = abs.toFixed(2).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const number = compact && decimals === '00' ? grouped : `${grouped},${decimals}`;
  return `${negative ? '−' : ''}${number} kr`;
}

export function formatNumber(value) {
  return new Intl.NumberFormat('en-GB').format(Number(value) || 0);
}

export function oreToDkkInput(ore) {
  if (ore === null || ore === undefined || ore === '') return '';
  const value = Number(ore) / 100;
  if (!Number.isFinite(value)) return '';
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

export function dkkToOre(input) {
  if (input === null || input === undefined) return null;
  const cleaned = String(input).trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100);
}

export function formatDate(iso, { dateOnly = false } = {}) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const options = dateOnly
    ? { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Copenhagen' }
    : {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Europe/Copenhagen',
      };
  return new Intl.DateTimeFormat('en-GB', options).format(date).replace(',', ' ·');
}

export function formatDay(day) {
  if (!day) return '';
  const date = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(date);
}

export function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/å/g, 'aa')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

export function titleCase(value) {
  const text = String(value || '').replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatPageKey(key) {
  const map = {
    home: 'Home',
    news: 'News',
    music: 'Music',
    shop: 'Shop',
    gallery: 'Gallery',
    bio: 'Bio',
    contact: 'Contact',
    foundation: 'Foundation',
    shows: 'Shows',
    checkout: 'Checkout',
    product: 'Product pages',
    success: 'Order success',
  };
  return map[key] || titleCase(key);
}

export function orderRef(order) {
  if (!order) return '';
  if (order.ref) return order.ref;
  return `NS-${1000 + Number(order.id || 0)}`;
}

export function fullAddress(shipping) {
  if (!shipping) return '';
  return [
    shipping.name,
    shipping.line1,
    shipping.line2,
    [shipping.postal_code, shipping.city].filter(Boolean).join(' '),
    shipping.state,
    shipping.country,
  ]
    .filter((line) => line && String(line).trim())
    .join('\n');
}

export function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}
