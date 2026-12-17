import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/i18n/all.ts';
import { fieldsOf, placeOf, priceOf } from '../src/lib/flyer/to-event.ts';

test('the city of a flyer, with its region and its country', () => {
  const at = (text: string, likely: 'US' | 'MX' = 'US') => Object.values(placeOf(text, likely)).join('|');
  assert.equal(at('El Centro, CA'), 'El Centro|CA|US');
  assert.equal(at(' El Centro , California '), 'El Centro|CA|US');
  assert.equal(at('El Centro, CA', 'MX'), 'El Centro|CA|US');
  assert.equal(at('Mexicali, BC, México'), 'Mexicali|BC|MX');
  assert.equal(at('Mexicali, BC, Mexico'), 'Mexicali|BC|MX');
  assert.equal(at('Mexicali, Baja California'), 'Mexicali|BC|MX');
  // What is not known is asked in the form.
  assert.equal(at('El Centro'), 'El Centro||US');
  assert.equal(at('El Centro, Zz'), 'El Centro||US');
  assert.equal(at('Tijuana', 'MX'), 'Tijuana||MX');
  assert.equal(at(''), '||US');
});

test('the price and the other fields of a flyer', () => {
  for (const price of ['', ' ', 'Free', 'gratis', '0', '$0', '0.00']) assert.equal(priceOf({ price }), '', price);
  for (const price of ['10', '$10', '$ 50 MXN', '0.50', '5 - 10']) assert.equal(priceOf({ price }), price);
  assert.equal(priceOf({}), '');
  assert.deepEqual(
    fieldsOf({ title: ' Sale ', details: 'Toys.', type: 'yard-sale', date: '2027-01-16', start: '07:00', end: '13:00', venue: 'Park', street: '1 Main St', city: 'X' }),
    { title: 'Sale', description: 'Toys.', eventType: 'yard-sale', date: '2027-01-16', startTime: '07:00', endTime: '13:00', venueName: 'Park', address: '1 Main St' },
  );
  assert.equal(fieldsOf({}).title, '');
});
