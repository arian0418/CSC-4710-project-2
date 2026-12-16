import { escapeHTML } from './api.js';
import {
  formatMoney,
  formatStatus,
  renderButton,
  renderForm,
  renderInput,
  renderNumber,
  renderProductSelect,
  renderSection,
  renderSelect,
  renderTable,
  renderTextarea,
} from './markup.js';

const OPEN_PROJECT_STATUSES = ['requested', 'quoted', 'countered'];
const QUOTABLE_STATUSES = ['requested', 'countered'];
const EDITABLE_ORDER_STATUSES = ['scheduled', 'in_progress'];
const INSTALLATION_OPTIONS = [
  ['in_progress', 'In progress'],
  ['completed', 'Completed'],
  ['canceled', 'Canceled'],
];
const QUOTE_RESPONSE_ACTIONS = [
  ['accept', 'Accept quote'],
  ['counter', 'Counterproposal'],
  ['reject', 'Reject quote'],
  ['cancel', 'Cancel request'],
];
const DEFAULT_WASTE_PERCENT = 10;
export const MAX_PHOTOS = 5;

export function renderProjectDetail(project, context) {
  return [
    renderButton('Back to projects', 'projects', 'secondary'),
    renderButton('Refresh', 'refresh', 'secondary'),
    `<h1>Project #${project.id}</h1>`,
    renderRequest(project, context),
    renderQuoteHistory(project),
    renderNegotiations(project),
    renderQuoteForm(project, context),
    renderResponseForm(project, context.isContractor),
    renderOrder(project, context.isContractor),
    renderBilling(project, context.isContractor),
  ].join('');
}

function renderRequest(project, { products, isContractor }) {
  const client = project.client;
  const contact = `${client.first_name} ${client.last_name} | ${client.email} | ${client.phone}`;
  const endDate = project.preferred_end || project.preferred_start;

  return renderSection(
    'Request',
    `
    <p class="tag">${escapeHTML(formatStatus(project.status))}</p>
    <p>${escapeHTML(contact)}</p>
    <p>${escapeHTML(project.service_address)}</p>
    <p>Preferred: ${escapeHTML(project.preferred_start)} to ${escapeHTML(endDate)} |
      Budget ${formatMoney(project.budget)} | ${escapeHTML(project.total_area)} sq. ft.</p>
    <p>${escapeHTML(project.notes || '')}</p>
    ${renderRooms(project.rooms, products)}
    ${renderPhotos(project.photos)}
    ${renderPhotoForm(project, isContractor)}`,
  );
}

function renderRooms(rooms, products) {
  const productName = (id) =>
    products.find((product) => product.id === id)?.name || `#${id}`;
  return renderTable(rooms, [
    ['name', 'Room'],
    ['area', 'Sq. ft.'],
    ['product_id', 'Product', productName],
    ['current_floor', 'Existing floor'],
    ['removal', 'Removal', (removal) => (removal ? 'Yes' : 'No')],
    ['pattern', 'Pattern'],
  ]);
}

function renderPhotos(photos) {
  const previews = photos.map(
    ({ id }) => `<div id="photo-${id}">
    ${renderButton(`View photo ${id}`, `photo:${id}`)}
  </div>`,
  );
  return `<div class="photos">${previews.join('')}</div>`;
}

function renderPhotoForm(project, isContractor) {
  const isOpen = OPEN_PROJECT_STATUSES.includes(project.status);
  if (isContractor || !isOpen || project.photos.length >= MAX_PHOTOS) return '';

  return renderForm(
    'photos',
    `
    <label>Add photos
      <input name="photos" type="file" accept="image/jpeg,image/png" multiple required>
    </label>`,
    'Upload photos',
  );
}

function renderQuoteHistory(project) {
  if (!project.quotes.length) {
    return renderSection('Quote history', '<p>No quotes yet.</p>');
  }

  const latestQuote = project.quotes.at(-1);
  const quotes = project.quotes.map((quote) => {
    const tables =
      renderQuoteMaterials(project, quote.id) +
      renderQuoteCharges(project.charges, quote.id);
    return renderQuote(quote, {
      tables,
      openAttribute: quote === latestQuote ? 'open' : '',
    });
  });
  return renderSection('Quote history', quotes.join(''));
}

function renderQuote(quote, { tables, openAttribute }) {
  const endDate = quote.scheduled_end || quote.scheduled_start;
  return `
    <details ${openAttribute}>
      <summary>Quote #${quote.id} | ${formatMoney(quote.total)} | ${escapeHTML(quote.created_at)}</summary>
      <p>Materials ${formatMoney(quote.material_cost)} | Labor ${formatMoney(quote.labor)} |
        Other ${formatMoney(quote.other)}</p>
      <p>Schedule: ${escapeHTML(quote.scheduled_start)} to ${escapeHTML(endDate)}</p>
      <p>${escapeHTML(quote.note || '')}</p>
      ${tables}
    </details>`;
}

function renderQuoteMaterials({ materials, rooms }, quoteId) {
  const quoteMaterials = materials.filter(
    (material) => material.quote_id === quoteId,
  );
  return renderTable(quoteMaterials, [
    [
      'room_id',
      'Room',
      (id) => rooms.find((room) => room.id === id)?.name || id,
    ],
    ['product_snapshot', 'Product', (product) => product.name],
    ['waste_percent', 'Waste %'],
    ['quantity', 'Estimated units'],
    ['unit_price', 'Unit price', formatMoney],
    ['cost', 'Cost', formatMoney],
    ['actual_quantity', 'Actual units'],
    ['installed_area', 'Installed sq. ft.'],
  ]);
}

function renderQuoteCharges(charges, quoteId) {
  const quoteCharges = charges.filter((charge) => charge.quote_id === quoteId);
  return renderTable(quoteCharges, [
    ['label', 'Charge / discount'],
    ['amount', 'Amount', formatMoney],
  ]);
}

function renderNegotiations(project) {
  return renderSection(
    'Negotiation history',
    renderTable(project.negotiations, [
      ['created_at', 'Date'],
      ['quote_id', 'Quote'],
      [
        'author_id',
        'Author',
        (authorId) => (authorId === project.client_id ? 'Client' : 'Anna'),
      ],
      ['action', 'Action'],
      ['note', 'Note'],
    ]),
  );
}

function renderQuoteForm(project, { products, isContractor }) {
  if (!isContractor || !QUOTABLE_STATUSES.includes(project.status)) return '';

  return renderForm(
    'quote',
    `
    <h2>Prepare quote</h2>
    <div class="fields">
      ${renderInput('Installation start', 'scheduled_start', 'date', project.preferred_start)}
      ${renderInput('Installation end', 'scheduled_end', 'date', project.preferred_end, '')}
      ${renderNumber('Labor ($)', 'labor', 0)}
    </div>
    ${renderTextarea('Quote note')}
    ${project.rooms.map((room) => renderMaterialFields(room, products)).join('')}
    <div id="charges"></div>
    ${renderButton('Add charge / discount', 'add-charge', 'secondary')}
    <p id="quote-total"></p>`,
    'Send quote',
  );
}

function renderMaterialFields(room, products) {
  return `
    <fieldset class="material" data-room="${room.id}">
      <legend>${escapeHTML(room.name)} - ${escapeHTML(room.area)} sq. ft.</legend>
      ${renderProductSelect(products, room.product_id)}
      ${renderNumber('Waste (%)', 'waste_percent', DEFAULT_WASTE_PERCENT)}
      <p class="estimate"></p>
    </fieldset>`;
}

function renderResponseForm(project, isContractor) {
  if (!OPEN_PROJECT_STATUSES.includes(project.status)) return '';

  const actions = requestActions(project.status, isContractor);
  return renderForm(
    'response',
    `
    <h2>Respond to request</h2>
    ${renderSelect('Action', 'action', actions)}
    ${renderTextarea('Explanation / counterproposal')}`,
    'Submit response',
  );
}

function requestActions(status, isContractor) {
  if (isContractor) return [['reject', 'Reject request']];
  if (status === 'quoted') return QUOTE_RESPONSE_ACTIONS;
  return [['cancel', 'Cancel request']];
}

function renderOrder(project, isContractor) {
  const { order } = project;
  if (!order) return '';
  const summary = renderSection(
    `Installation order #${order.id}`,
    `<p>Status: ${escapeHTML(formatStatus(order.status))} | Accepted ${escapeHTML(order.accepted_at)}</p>
<p>Installed: ${escapeHTML(order.installed_on || '-')} | Completed: ${escapeHTML(order.completed_on || '-')}</p>
<p>${escapeHTML(order.notes || '')}</p>`,
  );
  return summary + renderOrderForm(project, isContractor);
}

function renderOrderForm(project, isContractor) {
  const { order } = project;
  if (!isContractor || !EDITABLE_ORDER_STATUSES.includes(order.status))
    return '';

  return renderForm(
    'order',
    `
    <h2>Update installation</h2>
    ${renderSelect('Status', 'status', INSTALLATION_OPTIONS)}
    ${renderInput('Actual installation date', 'installed_on', 'date', order.installed_on, '')}
    ${renderTextarea('Completion notes', 'notes')}
    <div id="completion">
      ${renderInput('Completion date', 'completed_on', 'date', '', '')}
      ${renderInstallationFields(project)}
    </div>`,
    'Save installation',
  );
}

function renderInstallationFields({ materials, rooms, order }) {
  return materials
    .filter((material) => material.quote_id === order.quote_id)
    .map((material) => {
      const room = rooms.find(({ id }) => id === material.room_id);
      return renderInstalledMaterial(material, room);
    })
    .join('');
}

function renderInstalledMaterial(material, room) {
  const product = material.product_snapshot;
  return `
    <fieldset class="actual" data-material="${material.id}">
      <legend>${escapeHTML(product.name)} / ${escapeHTML(room?.name)}</legend>
      ${renderNumber(`Actual quantity (${product.unit})`, 'actual_quantity', material.quantity, 0.01)}
      ${renderNumber('Installed square feet', 'installed_area', room?.area, 0.01)}
    </fieldset>`;
}

function renderBillHistory(project) {
  const { bill } = project;
  if (!bill) return '';
  return renderSection(
    `Bill #${bill.id}`,
    `<h3>${formatMoney(bill.amount)} - ${escapeHTML(bill.status)}</h3>
<p>Issued ${escapeHTML(bill.created_at)} | Paid ${escapeHTML(bill.paid_at || 'Not paid')}</p>${renderTable(
      project.versions,
      [
        ['id', 'Version'],
        ['created_at', 'Date'],
        ['amount', 'Amount', formatMoney],
        ['note', 'Explanation'],
      ],
    )}${renderTable(project.messages, [
      ['version_id', 'Version'],
      ['created_at', 'Date'],
      [
        'author_id',
        'Author',
        (authorId) => (authorId === project.client_id ? 'Client' : 'Anna'),
      ],
      ['action', 'Action'],
      ['note', 'Message'],
    ])}`,
  );
}

function renderBillForm(project, isContractor) {
  const { bill, order } = project;
  if (!isContractor || order?.status !== 'completed' || bill?.status === 'paid')
    return '';
  return renderForm(
    'bill',
    `<h2>${bill ? 'Revise bill' : 'Issue bill'}</h2>${renderNumber(
      'Final amount ($)',
      'amount',
      bill?.amount ??
        project.quotes.find((quote) => quote.id === order.quote_id)?.total ??
        0,
    )}${renderTextarea('Explanation', 'note', '', true)}`,
    'Save bill',
  );
}

function renderBilling(project, isContractor) {
  const { bill } = project;
  const billDetails =
    renderBillHistory(project) + renderBillForm(project, isContractor);
  if (!bill || bill.status === 'paid') return billDetails;

  const message =
    !isContractor || bill.status === 'disputed'
      ? renderBillMessageForm(isContractor)
      : '';
  const payment = isContractor ? '' : renderPayment(bill);
  return billDetails + message + payment;
}

function renderBillMessageForm(isContractor) {
  return renderForm(
    'message',
    `<h2>${isContractor ? 'Reply to dispute' : 'Dispute bill'}</h2>${renderTextarea('Message', 'note', '', true)}`,
    'Send message',
  );
}

function renderPayment(bill) {
  return renderSection(
    'Payment',
    `<p>Pay ${formatMoney(bill.amount)} using your registered simulated card.</p>${renderButton('Pay bill', 'pay')}`,
  );
}
