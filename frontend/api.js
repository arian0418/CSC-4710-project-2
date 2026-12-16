export const BASE = 'http://127.0.0.1:5050';
export const reports = [
  ['best-customers', 'Best Customers'],
  ['window-shoppers', 'Window Shoppers'],
  ['sales', "This Month's Flooring Sales"],
  ['inactive', 'Registered but Inactive Clients'],
  ['largest', 'Largest Flooring Project'],
  ['popular', 'Most Popular Flooring Materials'],
  ['overruns', 'Material Cost Analysis'],
  ['overdue', 'Overdue Bills'],
  ['problem-customers', 'Problem Customers'],
  ['excellent-customers', 'Excellent Customers'],
];
const HTML_ENTITIES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const SALES_MONTH = /^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/;
const PERCENT_SCALE = 100;
const CENTS_PER_DOLLAR = 100;
const AREA_PRECISION = 100;

export function escapeHTML(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (character) => HTML_ENTITIES[character],
  );
}

export function optional(body, key, value) {
  if (value !== '' && value != null) body[key] = value;
  return body;
}

export function reportPath(key, month) {
  if (!reports.some(([reportKey]) => reportKey === key))
    throw Error('Unknown report');
  if (key === 'sales') {
    if (!SALES_MONTH.test(month)) throw Error('Select a valid month');
    return '/dashboard/sales?month=' + encodeURIComponent(month);
  }
  return '/dashboard/' + key;
}
export async function request(
  path,
  { method = 'GET', body, token, fetcher = globalThis.fetch } = {},
) {
  const response = await sendRequest(path, { method, body, token, fetcher });
  const data = await readResponse(response);

  if (!response.ok) {
    const error = Error(data.message || 'Request failed');
    error.status = response.status;
    throw error;
  }
  return data;
}

async function sendRequest(path, { method, body, token, fetcher }) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  try {
    const options = { method, headers };
    if (body !== undefined) options.body = JSON.stringify(body);
    return await fetcher(BASE + path, options);
  } catch {
    throw Error('Cannot reach backend. Start the API on port 5050.');
  }
}

async function readResponse(response) {
  try {
    return await response.json();
  } catch {
    throw Error(`Invalid API response (${response.status})`);
  }
}

export function estimate(area, wastePercent, product) {
  const requiredArea =
    Number(area) * (1 + Number(wastePercent) / PERCENT_SCALE);
  const quantity =
    product.unit === 'sqft'
      ? Math.round((requiredArea + Number.EPSILON) * AREA_PRECISION) /
        AREA_PRECISION
      : Math.ceil(requiredArea / Number(product.coverage));
  const total = quantity * Number(product.unit_price);

  return {
    quantity,
    cost: Math.round(total * CENTS_PER_DOLLAR) / CENTS_PER_DOLLAR,
  };
}
