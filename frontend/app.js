import {
  request,
  reports,
  reportPath,
  escapeHTML,
  optional,
  estimate,
} from './api.js';
import {
  formatMoney,
  formatStatus,
  renderProductSelect,
  renderButton,
  renderInput,
  renderNumber,
  renderTextarea,
  renderSelect,
  renderForm,
  renderSection,
  renderTable,
  renderReportTable,
} from './markup.js';
import { MAX_PHOTOS, renderProjectDetail } from './project-detail.js';

const app = document.querySelector('#app');
const nav = document.querySelector('#nav');
const notice = document.querySelector('#notice');

const PAYMENT_CARDS = [
  ['tok_visa', 'Test Visa'],
  ['tok_mastercard', 'Test Mastercard'],
];
const MEASUREMENT_OPTIONS = [
  ['area', 'Total square feet'],
  ['dimensions', 'Length and width'],
];
const PRODUCT_TEXT_FIELDS = ['name', 'category', 'brand', 'material', 'color'];
const PRICING_UNITS = [
  ['sqft', 'Square foot'],
  ['box', 'Box'],
  ['piece', 'Piece'],
];
const AVAILABILITY_OPTIONS = [
  ['true', 'Active'],
  ['false', 'Retired'],
];
const SESSION_KEY = 'flooring-token';
const NAVIGATION_PAGES = ['projects', 'catalog', 'new', 'reports'];
const MAX_ROOMS = 100;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png'];
const MAX_WASTE_PERCENT = 100;

let token = sessionStorage.getItem(SESSION_KEY);
let user = null;
let products = [];
let page = 'projects';
let selectedProjectId = null;
let detail;
let report = reports[0][0];
let month = new Date().toISOString().slice(0, 7);
let busy = false;

function projectPath() {
  return `/projects/${selectedProjectId}`;
}

function api(path, method = 'GET', body) {
  return request(path, { method, body, token });
}

function readFormValue(formElement, name) {
  return String(new FormData(formElement).get(name) ?? '').trim();
}

function readFormNumber(formElement, name) {
  return Number(readFormValue(formElement, name));
}

function addOptionalFields(body, formElement, ...names) {
  for (const name of names)
    optional(body, name, readFormValue(formElement, name));
  return body;
}

function isContractor() {
  return user?.role === 'contractor';
}

function showNotice(message) {
  notice.textContent = message;
  notice.className = '';
}

function showError(message) {
  notice.textContent = message;
  notice.className = 'error';
}

function clearSession() {
  token = null;
  user = null;
  products = [];
  selectedProjectId = null;
  sessionStorage.removeItem(SESSION_KEY);
}
function renderNavigation() {
  nav.innerHTML = user
    ? renderButton('Projects', 'projects', 'secondary') +
      renderButton('Catalog', 'catalog', 'secondary') +
      (isContractor()
        ? renderButton('Reports', 'reports', 'secondary')
        : renderButton('New request', 'new', 'secondary')) +
      renderButton('Sign out', 'logout', 'secondary')
    : '';
}
function showSignIn() {
  renderNavigation();
  app.innerHTML = `
    <div class="hero">
      <h1>Flooring made simple</h1>
      <p>Plan your rooms, request a quote and manage your installation from start to finish.</p>
    </div>
    <div class="grid">${renderLoginForm()}${renderRegistrationForm()}</div>`;
}

function renderLoginForm() {
  return renderForm(
    'login',
    `
    <h2>Sign in</h2>
    ${renderInput('Email', 'email', 'email')}
    ${renderInput('Password', 'password', 'password')}`,
    'Sign in',
  );
}

function renderRegistrationForm() {
  return renderForm(
    'register',
    `
    <h2>Create client account</h2>
    ${renderInput('First name', 'first_name')}
    ${renderInput('Last name', 'last_name')}
    ${renderInput('Address', 'address')}
    ${renderInput('Phone', 'phone', 'tel')}
    ${renderInput('Email', 'email', 'email')}
    ${renderInput(
      'Password (12 or more characters)',
      'password',
      'password',
      '',
      'required minlength="12" maxlength="128"',
    )}
    ${renderSelect('Simulated payment card', 'card_token', PAYMENT_CARDS)}
    <p class="muted">Do not enter real card information.</p>`,
    'Register',
  );
}

const pageLoaders = {
  projects: showProjects,
  catalog: showCatalog,
  new: showNewRequest,
  detail: loadProject,
  reports: showReports,
};

async function render() {
  if (!user) {
    showSignIn();
    return;
  }

  renderNavigation();
  app.innerHTML = '<p>Loading...</p>';
  await pageLoaders[page]();
}

async function showProjects() {
  const projects = await api('/projects');
  const title = isContractor()
    ? 'Manage flooring projects'
    : 'My flooring projects';
  const createButton = isContractor()
    ? ''
    : renderButton('Create request', 'new');
  const emptyMessage = projects.length ? '' : '<p>No projects yet.</p>';

  app.innerHTML = `
    <h1>${title}</h1>
    <p>Signed in as ${escapeHTML(fullName(user))}</p>
    ${createButton}
    <div class="grid">${projects.map(renderProjectCard).join('')}</div>
    ${emptyMessage}`;
}

function renderProjectCard(project) {
  const orderStatus = formatStatus(project.order_status || 'Not created');
  const billStatus = formatStatus(project.bill_status || 'Not issued');

  return renderSection(
    `Project #${project.id} - ${project.service_address}`,
    `
    <p>${escapeHTML(fullName(project))}</p>
    <p class="tag">${escapeHTML(formatStatus(project.status))}</p>
    <p>${escapeHTML(project.total_area)} sq. ft. | Budget ${formatMoney(project.budget)}</p>
    <p>Order: ${escapeHTML(orderStatus)} | Bill: ${escapeHTML(billStatus)}</p>
    ${renderButton('View project', `detail:${project.id}`)}`,
  );
}

function fullName(person) {
  return `${person.first_name} ${person.last_name}`;
}

async function showCatalog() {
  products = await api('/products');
  const addButton = isContractor()
    ? renderButton('Add product', 'product:new')
    : '';

  app.innerHTML = `
    <h1>Flooring catalog</h1>
    ${addButton}
    <div class="grid">${products.map(renderProductCard).join('')}</div>
    <div id="editor"></div>`;
}

function renderProductCard(product) {
  const coverage = product.coverage
    ? `${product.coverage} sq. ft. coverage`
    : '';
  const editButton = isContractor()
    ? renderButton('Edit product', `product:${product.id}`)
    : '';

  return renderSection(
    product.name,
    `
    <p>${escapeHTML(product.category + ' | ' + product.brand)}</p>
    <p>${escapeHTML(product.material + ' | ' + product.color)}</p>
    <h3>${formatMoney(product.unit_price)} / ${escapeHTML(product.unit)}</h3>
    <p>${escapeHTML(product.dimensions || '')} ${escapeHTML(coverage)}</p>
    <p>${escapeHTML(product.description || '')}</p>
    <p>${product.active ? 'Available' : 'Retired'}</p>
    ${editButton}`,
  );
}

async function showNewRequest() {
  products = await api('/products');
  const hasActiveProducts = products.some((product) => product.active);
  const content = hasActiveProducts
    ? renderRequestForm(user.address)
    : '<p>No active products are available. Contact Anna.</p>';

  app.innerHTML = `<h1>New flooring request</h1>${content}`;
  if (hasActiveProducts) addRoom();
}

function renderRequestForm(address) {
  return renderForm(
    'project',
    `
    <div class="fields">
      ${renderInput('Service address', 'service_address', 'text', address)}
      ${renderInput('Preferred start', 'preferred_start', 'date')}
      ${renderInput('Preferred end', 'preferred_end', 'date', '', '')}
      ${renderNumber('Budget ($)', 'budget')}
    </div>
    ${renderTextarea('Project notes', 'notes')}
    <div id="rooms"></div>
    ${renderButton('Add room', 'add-room', 'secondary')}
    <p id="area-total"></p>
    <label>Optional photos (up to 5, JPEG/PNG, 2 MiB each)
      <input type="file" name="photos" accept="image/jpeg,image/png" multiple>
    </label>`,
    'Submit request',
  );
}

async function loadProject() {
  const project = await api(projectPath());
  products = await api('/products');
  showDetail(project);
}

function addRoom() {
  const rooms = document.querySelector('#rooms');
  if (rooms.children.length >= MAX_ROOMS) return;

  const room = document.createElement('fieldset');
  room.className = 'room';
  room.innerHTML = renderRoomFields(products);
  rooms.append(room);
  syncRoom(room);
}

function renderRoomFields(products) {
  return `
    <legend>Room / area</legend>
    <div class="fields">
      ${renderInput('Room name', 'name')}
      ${renderProductSelect(products)}
      ${renderSelect('Measurement', 'mode', MEASUREMENT_OPTIONS)}
      ${renderNumber('Square feet', 'area', '', 0.01)}
      ${renderNumber('Length (ft)', 'length_ft', '', 0.01)}
      ${renderNumber('Width (ft)', 'width_ft', '', 0.01)}
      ${renderInput('Current flooring', 'current_floor', 'text', '', '')}
      ${renderInput('Installation pattern', 'pattern', 'text', '', '')}
      <label>Remove existing floor<input name="removal" type="checkbox"></label>
    </div>
    ${renderButton('Remove room', 'remove-room', 'secondary')}`;
}

function syncRoom(room) {
  const usesArea = readControl(room, 'mode') === 'area';
  for (const name of ['area', 'length_ft', 'width_ft']) {
    const input = room.querySelector(`[name=${name}]`);
    const label = input.closest('label');
    input.disabled = (name === 'area') !== usesArea;
    label.hidden = input.disabled;
    label.style.display = input.disabled ? 'none' : '';
  }
  updateTotalArea();
}

function updateTotalArea() {
  const rooms = Array.from(document.querySelectorAll('.room'));
  const total = rooms.reduce((area, room) => area + measureRoom(room), 0);
  document.querySelector('#area-total').textContent =
    `Total requested area: ${total.toFixed(2)} sq. ft.`;
}

function measureRoom(room) {
  const measurement = readMeasurement(room);
  return measurement.area ?? measurement.length_ft * measurement.width_ft;
}

function readMeasurement(room) {
  if (readControl(room, 'mode') === 'area') {
    return { area: Number(readControl(room, 'area')) };
  }
  return {
    length_ft: Number(readControl(room, 'length_ft')),
    width_ft: Number(readControl(room, 'width_ft')),
  };
}

function readControl(container, name) {
  return container.querySelector(`[name=${name}]`).value;
}

function editProduct(id) {
  const product = products.find((item) => item.id === Number(id)) ?? {};
  const editor = document.querySelector('#editor');
  editor.innerHTML = renderProductForm(product);
  editor.scrollIntoView();
}

function renderProductForm(product) {
  const textFields = PRODUCT_TEXT_FIELDS.map((name) =>
    renderInput(formatStatus(name), name, 'text', product[name]),
  ).join('');

  return renderForm(
    'product',
    `
    <h2>${product.id ? 'Edit product' : 'Add product'}</h2>
    <input type="hidden" name="id" value="${escapeHTML(product.id || '')}">
    <div class="fields">
      ${textFields}
      ${renderNumber('Unit price ($)', 'unit_price', product.unit_price, 0.01)}
      ${renderSelect('Pricing unit', 'unit', PRICING_UNITS, product.unit)}
      ${renderInput('Dimensions', 'dimensions', 'text', product.dimensions, '')}
      ${renderInput(
        'Coverage (sq. ft. per unit)',
        'coverage',
        'number',
        product.coverage,
        'min="0.0001" step="0.0001"',
      )}
      ${renderSelect('Availability', 'active', AVAILABILITY_OPTIONS, String(product.active ?? true))}
    </div>
    ${renderTextarea('Description', 'description', product.description)}`,
    'Save product',
  );
}

function showDetail(project) {
  detail = project;
  app.innerHTML = renderProjectDetail(project, {
    products,
    isContractor: isContractor(),
  });
  syncOrder();
  syncQuote();
}

function syncOrder() {
  const orderForm = document.querySelector('#order');
  if (!orderForm) return;
  const completed = readFormValue(orderForm, 'status') === 'completed';
  const completion = orderForm.querySelector('#completion');
  completion.hidden = !completed;
  for (const input of completion.querySelectorAll('input'))
    input.disabled = !completed;
  orderForm.elements.completed_on.required = completed;
  orderForm.elements.installed_on.required =
    completed && !detail.order.installed_on;
}
function syncQuote() {
  const quoteForm = document.querySelector('#quote');
  if (!quoteForm) return;

  const labor = readFormNumber(quoteForm, 'labor');
  const materialCosts = Array.from(
    quoteForm.querySelectorAll('.material'),
    updateMaterialEstimate,
  );
  const charges = Array.from(quoteForm.querySelectorAll('.charge'), (charge) =>
    Number(readControl(charge, 'amount')),
  );
  const total = [...materialCosts, ...charges].reduce(
    (sum, amount) => sum + amount,
    labor,
  );

  quoteForm.querySelector('#quote-total').textContent =
    `Estimated total: ${formatMoney(total)} (server calculates final quote)`;
}

function updateMaterialEstimate(material) {
  const { room_id, product_id, waste_percent } = readQuoteMaterial(material);
  const product = products.find((item) => item.id === product_id);
  const estimateLabel = material.querySelector('.estimate');
  if (!product) {
    estimateLabel.textContent = 'Select an active product';
    return 0;
  }

  const room = detail.rooms.find((item) => item.id === room_id);
  const { quantity, cost } = estimate(room.area, waste_percent, product);
  estimateLabel.textContent = `${quantity} ${product.unit} | ${formatMoney(cost)}`;
  return cost;
}

function showReports() {
  app.innerHTML = `<h1>Anna’s business dashboard</h1>${renderForm(
    'report',
    renderSelect('Report', 'report', reports, report) +
      renderInput('Month (for flooring sales)', 'month', 'month', month) +
      '<p class="muted">Run again after changing records through the website to compare results.</p>',
    'Run report',
  )}<div id="report-result">
</div>`;
}
async function runReport() {
  document.querySelector('#report-result').innerHTML =
    '<p>Loading report...</p>';
  const rows = await api(reportPath(report, month));
  document.querySelector('#report-result').innerHTML = renderSection(
    reports.find((option) => option[0] === report)[1],
    `<p>${rows.length} result(s)</p>${renderReportTable(rows)}`,
  );
}
async function upload(id, files) {
  for (const file of files) {
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    await api(`/projects/${id}/photos`, 'POST', { mime: file.type, data });
  }
}
function validatePhotos(files, max) {
  if (
    files.length > max ||
    files.some(
      (file) => !PHOTO_TYPES.includes(file.type) || file.size > MAX_PHOTO_BYTES,
    )
  )
    throw Error(`Select up to ${max} JPEG or PNG photos, each at most 2 MiB.`);
}

const formHandlers = {
  login: signIn,
  register: registerClient,
  product: saveProduct,
  project: createProject,
  photos: addPhotos,
  quote: sendQuote,
  response: respondToProject,
  order: saveInstallation,
  bill: saveBill,
  message: sendBillMessage,
  report: runSelectedReport,
};

async function submitForm(formElement) {
  const formId = formElement.getAttribute('id');
  if (!Object.hasOwn(formHandlers, formId)) throw Error('Unknown form');
  await formHandlers[formId](formElement);
}

async function refreshAfterSave() {
  await render();
  showNotice('Saved successfully.');
}

async function signIn(formElement) {
  const session = await api('/login', 'POST', {
    email: readFormValue(formElement, 'email'),
    password: formElement.elements.password.value,
  });
  token = session.token;
  user = session.user;
  sessionStorage.setItem(SESSION_KEY, token);
  page = 'projects';
  await refreshAfterSave();
}

async function registerClient(formElement) {
  const body = Object.fromEntries(new FormData(formElement));
  const client = await api('/register', 'POST', body);
  formElement.reset();
  showNotice(`Account created. Client ID: ${client.id}. Sign in to continue.`);
}

async function saveProduct(formElement) {
  const product = {};
  for (const name of [...PRODUCT_TEXT_FIELDS, 'unit'])
    product[name] = readFormValue(formElement, name);
  product.unit_price = readFormNumber(formElement, 'unit_price');
  product.active = readFormValue(formElement, 'active') === 'true';
  for (const name of ['dimensions', 'description'])
    product[name] = readFormValue(formElement, name) || null;
  product.coverage = readFormValue(formElement, 'coverage')
    ? readFormNumber(formElement, 'coverage')
    : null;
  if (product.unit !== 'sqft' && !product.coverage)
    throw Error('Coverage is required for boxes and pieces.');
  const id = readFormValue(formElement, 'id');
  await api(`/products${id ? `/${id}` : ''}`, id ? 'PUT' : 'POST', product);
  await refreshAfterSave();
}

async function createProject(formElement) {
  const files = [...formElement.elements.photos.files];
  validatePhotos(files, MAX_PHOTOS);
  const project = readProjectForm(formElement);
  const result = await api('/projects', 'POST', project);

  selectedProjectId = result.id;
  page = 'detail';
  try {
    await upload(selectedProjectId, files);
  } catch (error) {
    await render();
    throw Error(
      `Project created, but photo upload failed: ${error.message}; upload remaining photos from the project.`,
    );
  }
  await refreshAfterSave();
}

function readProjectForm(formElement) {
  const project = {
    service_address: readFormValue(formElement, 'service_address'),
    preferred_start: readFormValue(formElement, 'preferred_start'),
    budget: readFormNumber(formElement, 'budget'),
    rooms: Array.from(formElement.querySelectorAll('.room'), readRoom),
  };
  addOptionalFields(project, formElement, 'preferred_end', 'notes');
  if (!project.rooms.length) throw Error('Add at least one room.');
  if (
    project.preferred_end &&
    project.preferred_end < project.preferred_start
  ) {
    throw Error('Preferred end must be on or after the start date.');
  }
  return project;
}

function readRoom(room) {
  const roomData = {
    name: readControl(room, 'name').trim(),
    product_id: Number(readControl(room, 'product_id')),
    removal: room.querySelector('[name=removal]').checked,
    ...readMeasurement(room),
  };
  optional(
    roomData,
    'current_floor',
    readControl(room, 'current_floor').trim(),
  );
  return optional(roomData, 'pattern', readControl(room, 'pattern').trim());
}

async function addPhotos(formElement) {
  const files = [...formElement.elements.photos.files];
  validatePhotos(files, MAX_PHOTOS - detail.photos.length);
  try {
    await upload(selectedProjectId, files);
  } catch (error) {
    await render();
    throw Error(
      `Some photos may have been saved. Check the project before retrying: ${error.message}`,
    );
  }
  await refreshAfterSave();
}

async function sendQuote(formElement) {
  const quote = readQuoteForm(formElement);
  await api(projectPath() + '/quotes', 'POST', quote);
  await refreshAfterSave();
}

function readQuoteForm(formElement) {
  const quote = {
    scheduled_start: readFormValue(formElement, 'scheduled_start'),
    labor: readFormNumber(formElement, 'labor'),
    materials: Array.from(
      formElement.querySelectorAll('.material'),
      readQuoteMaterial,
    ),
    charges: Array.from(
      formElement.querySelectorAll('.charge'),
      readQuoteCharge,
    ),
  };

  addOptionalFields(quote, formElement, 'scheduled_end', 'note');
  if (quote.scheduled_end && quote.scheduled_end < quote.scheduled_start) {
    throw Error('Installation end must be on or after the start date.');
  }
  if (
    quote.materials.some(
      (material) => material.waste_percent > MAX_WASTE_PERCENT,
    )
  ) {
    throw Error('Waste must be between 0 and 100 percent.');
  }
  return quote;
}

function readQuoteMaterial(material) {
  return {
    room_id: Number(material.dataset.room),
    product_id: Number(readControl(material, 'product_id')),
    waste_percent: Number(readControl(material, 'waste_percent')),
  };
}

function readQuoteCharge(charge) {
  return {
    label: readControl(charge, 'label').trim(),
    amount: Number(readControl(charge, 'amount')),
  };
}

async function respondToProject(formElement) {
  const action = readFormValue(formElement, 'action');
  const response = addOptionalFields({ action }, formElement, 'note');
  if (detail.quotes.length) response.quote_id = detail.quotes.at(-1).id;
  if ((action === 'counter' || isContractor()) && !response.note)
    throw Error('An explanation is required.');
  if (
    ['accept', 'reject', 'cancel'].includes(action) &&
    !confirm(`Confirm ${action}?`)
  )
    return;
  await api(projectPath() + '/responses', 'POST', response);
  await refreshAfterSave();
}

async function saveInstallation(formElement) {
  const order = addOptionalFields(
    { status: readFormValue(formElement, 'status') },
    formElement,
    'installed_on',
    'notes',
  );
  if (order.status === 'completed') {
    order.completed_on = readFormValue(formElement, 'completed_on');
    if (order.completed_on < (order.installed_on || detail.order.installed_on))
      throw Error('Completion date must be on or after installation.');
    order.installations = [...formElement.querySelectorAll('.actual')].map(
      (material) => ({
        material_id: Number(material.dataset.material),
        actual_quantity: Number(
          material.querySelector('[name=actual_quantity]').value,
        ),
        installed_area: Number(
          material.querySelector('[name=installed_area]').value,
        ),
      }),
    );
  }
  await api(projectPath() + '/order', 'POST', order);
  await refreshAfterSave();
}

async function saveBill(formElement) {
  const bill = {
    amount: readFormNumber(formElement, 'amount'),
    note: readFormValue(formElement, 'note'),
  };
  if (detail.bill) bill.version_id = detail.bill.version_id;
  await api(projectPath() + '/bills', 'POST', bill);
  await refreshAfterSave();
}

async function sendBillMessage(formElement) {
  await api(projectPath() + '/messages', 'POST', {
    version_id: detail.bill.version_id,
    note: readFormValue(formElement, 'note'),
  });
  await refreshAfterSave();
}

async function runSelectedReport(formElement) {
  report = readFormValue(formElement, 'report');
  month = readFormValue(formElement, 'month');
  await runReport();
  showNotice('Report refreshed.');
}

async function runWhileIdle(work) {
  if (busy) return;

  busy = true;
  showNotice('');
  setButtonsDisabled(true);
  try {
    await work();
  } catch (error) {
    handleActionError(error);
  } finally {
    busy = false;
    setButtonsDisabled(false);
  }
}

function setButtonsDisabled(disabled) {
  for (const button of document.querySelectorAll('button')) {
    button.disabled = disabled;
  }
}

function handleActionError(error) {
  if (error.status === 401 && user) {
    clearSession();
    showSignIn();
  }
  if (app.textContent.trim() === 'Loading...') {
    app.innerHTML = `
      <p>Unable to load this page.</p>
      ${renderButton('Retry', 'refresh', 'secondary')}
      ${renderButton('Projects', 'projects', 'secondary')}`;
  }
  showError(error.message);
}

document.addEventListener('submit', (event) => {
  event.preventDefault();
  runWhileIdle(() => submitForm(event.target));
});
document.addEventListener('input', (event) => {
  const room = event.target.closest('.room');
  if (room) syncRoom(room);
  if (event.target.closest('#quote')) syncQuote();
  if (event.target.closest('#order')) syncOrder();
});
document.addEventListener('click', (event) => {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const [action, id] = control.dataset.action.split(':');
  runWhileIdle(() => runAction(action, { id, control }));
});

const actionHandlers = {
  logout: signOut,
  detail: ({ id }) => openProject(id),
  refresh: render,
  product: ({ id }) => editProduct(id),
  'add-room': addRoom,
  'remove-room': ({ control }) => removeRoom(control),
  'add-charge': addCharge,
  'remove-charge': ({ control }) => removeCharge(control),
  photo: ({ id }) => showPhoto(id),
  pay: payBill,
};

async function runAction(action, target) {
  if (NAVIGATION_PAGES.includes(action)) {
    page = action;
    await render();
    return;
  }
  if (Object.hasOwn(actionHandlers, action))
    await actionHandlers[action](target);
}

async function signOut() {
  try {
    await api('/logout', 'POST');
  } finally {
    clearSession();
    showSignIn();
  }
}

async function openProject(id) {
  selectedProjectId = Number(id);
  page = 'detail';
  await render();
}

function removeRoom(control) {
  if (document.querySelectorAll('.room').length > 1) {
    control.closest('.room').remove();
    syncRoom(document.querySelector('.room'));
  }
}

function addCharge() {
  const charge = document.createElement('fieldset');
  charge.className = 'charge';
  charge.innerHTML =
    renderInput('Charge label', 'label') +
    renderInput(
      'Amount (negative for discount)',
      'amount',
      'number',
      '0',
      'required step=".01"',
    ) +
    renderButton('Remove charge', 'remove-charge', 'secondary');
  document.querySelector('#charges').append(charge);
  syncQuote();
}

function removeCharge(control) {
  control.closest('.charge').remove();
  syncQuote();
}

async function showPhoto(id) {
  const photo = await api(projectPath() + '/photos?photo_id=' + id);
  if (!PHOTO_TYPES.includes(photo.mime)) throw Error('Invalid image type');
  const image = document.createElement('img');
  image.alt = `Project photo ${id}`;
  image.src = `data:${photo.mime};base64,${photo.data}`;
  document.querySelector(`#photo-${id}`).replaceChildren(image);
}

async function payBill() {
  if (confirm(`Pay ${formatMoney(detail.bill.amount)} using your test card?`)) {
    await api(projectPath() + '/payments', 'POST', {
      version_id: detail.bill.version_id,
    });
    await render();
    showNotice('Payment recorded.');
  }
}

async function restoreSession() {
  if (token) {
    try {
      user = await api('/me');
      await render();
    } catch (error) {
      clearSession();
      showSignIn();
      showError(error.message);
    }
  } else showSignIn();
}

restoreSession();
