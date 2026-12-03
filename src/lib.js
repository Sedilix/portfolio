export const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');
export const monthYear = (date) => new Date(date).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
export const span = (from, to) => [from, to || 'Present'].filter(Boolean).join(' – ');
