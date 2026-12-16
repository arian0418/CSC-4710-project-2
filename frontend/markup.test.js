import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTable } from './markup.js';

test('table cells escape formatted values and preserve zero and missing values', () => {
  const rows = [{ label: '<Oak>', quantity: 0, area: null }];
  const columns = [
    ['label', 'Product', (label) => `${label} & trim`],
    ['quantity', 'Quantity'],
    ['area', 'Area'],
  ];

  assert.match(
    renderTable(rows, columns),
    /<td>&lt;Oak&gt; &amp; trim<\/td><td>0<\/td><td>-<\/td>/,
  );
});
