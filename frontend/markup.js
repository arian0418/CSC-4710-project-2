import { escapeHTML } from './api.js';

export function formatMoney(amount) {
  return Number(amount).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
  });
}

export function formatStatus(value) {
  return String(value ?? '').replaceAll('_', ' ');
}

export function renderButton(label, action, className = '') {
  return `<button type="button" class="${className}" data-action="${action}">
    ${escapeHTML(label)}</button>`;
}

export function renderInput(
  label,
  name,
  type = 'text',
  value = '',
  attributes = 'required',
) {
  return `<label>${escapeHTML(label)}
    <input name="${name}" type="${type}" value="${escapeHTML(value)}" ${attributes}>
  </label>`;
}

export function renderNumber(label, name, value = '', minimum = 0) {
  return renderInput(
    label,
    name,
    'number',
    value,
    `required min="${minimum}" step=".01"`,
  );
}

export function renderTextarea(
  label,
  name = 'note',
  value = '',
  required = false,
) {
  return `<label>${escapeHTML(label)}
    <textarea name="${name}" ${required ? 'required' : ''}>${escapeHTML(value)}</textarea>
  </label>`;
}

export function renderSelect(label, name, options, value = '') {
  const optionMarkup = options
    .map(([id, title]) => {
      const selected = String(id) === String(value) ? 'selected' : '';
      return `<option value="${escapeHTML(id)}" ${selected}>${escapeHTML(title)}</option>`;
    })
    .join('');

  return `<label>${escapeHTML(label)}
    <select name="${name}" required>${optionMarkup}</select>
  </label>`;
}

export function renderForm(id, body, submitLabel) {
  return `<form id="${id}" class="card">
    ${body}
    <button type="submit">${escapeHTML(submitLabel)}</button>
  </form>`;
}

export function renderSection(title, body) {
  return `<section class="card">
    <h2>${escapeHTML(title)}</h2>
    ${body}
  </section>`;
}

export function renderTable(rows, columns) {
  if (!rows.length) return '<p class="muted">No records found.</p>';

  const headings = columns.map(
    ([, label]) => `<th scope="col">${escapeHTML(label)}</th>`,
  );
  const body = rows.map((row) => renderTableRow(row, columns));
  return `<div class="table">
    <table>
      <thead><tr>${headings.join('')}</tr></thead>
      <tbody>${body.join('')}</tbody>
    </table>
  </div>`;
}

function renderTableRow(row, columns) {
  const cells = columns.map(([key, , format]) => {
    const value = format ? format(row[key], row) : (row[key] ?? '-');
    return `<td>${escapeHTML(value)}</td>`;
  });
  return `<tr>${cells.join('')}</tr>`;
}

export function renderReportTable(rows) {
  const columns = Object.keys(rows[0] ?? {}).map((key) => [
    key,
    formatStatus(key),
  ]);
  return renderTable(rows, columns);
}

export function renderProductSelect(products, productId) {
  const activeOptions = products
    .filter((product) => product.active)
    .map((product) => [
      product.id,
      `${product.name} - ${formatMoney(product.unit_price)} / ${product.unit}`,
    ]);
  const options = [['', 'Select an active product'], ...activeOptions];
  return renderSelect(
    'Flooring product',
    'product_id',
    options,
    productId ?? '',
  );
}
