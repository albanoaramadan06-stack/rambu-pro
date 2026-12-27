import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORLD_CURRENCY_CODES,
  WORLD_CURRENCY_OPTIONS,
  convertUsdToCurrency,
  formatCurrencyAmount,
  sanitizeExchangeRate,
} from './currencies';

test('WORLD_CURRENCY_OPTIONS puts SSP, USD, EUR, GBP first then sorts remaining alphabetically with zero duplicates', () => {
  assert.deepEqual(WORLD_CURRENCY_CODES.slice(0, 4), ['SSP', 'USD', 'EUR', 'GBP']);

  // No duplicates anywhere
  const unique = new Set(WORLD_CURRENCY_CODES);
  assert.equal(unique.size, WORLD_CURRENCY_CODES.length);

  // Remaining items strictly alphabetical by ISO code
  const rest = WORLD_CURRENCY_CODES.slice(4);
  const sortedRest = [...rest].sort((a, b) => a.localeCompare(b));
  assert.deepEqual(rest, sortedRest);

  // Includes all previously existing currencies
  for (const code of ['USD', 'TZS', 'KES', 'UGX', 'GHS', 'NGN', 'RWF', 'EUR', 'GBP']) {
    assert.ok(unique.has(code), `missing existing currency ${code}`);
  }

  // Includes African currencies across East, West, Central, North, and Southern Africa
  for (const code of [
    'SSP', 'KES', 'TZS', 'UGX', 'RWF', 'BIF', 'SOS', 'ETB', 'ERN', 'DJF',
    'SDG', 'EGP', 'LYD', 'TND', 'DZD', 'MAD', 'MRU',
    'XOF', 'XAF', 'NGN', 'GHS', 'GMD', 'GNF', 'SLE', 'LRD', 'CVE', 'STN',
    'CDF', 'AOA', 'ZMW', 'ZWG', 'ZWL', 'MWK', 'MZN', 'ZAR', 'BWP', 'NAD',
    'LSL', 'SZL', 'MGA', 'MUR', 'SCR', 'KMF',
  ]) {
    assert.ok(unique.has(code), `missing African currency ${code}`);
  }

  assert.ok(WORLD_CURRENCY_OPTIONS.length >= 150);
});

test('exchange rate sanitizer and USD conversion helper work accurately', () => {
  assert.equal(sanitizeExchangeRate('3500'), 3500);
  assert.equal(sanitizeExchangeRate('0'), null);
  assert.equal(sanitizeExchangeRate('-5'), null);
  assert.equal(sanitizeExchangeRate('abc'), null);

  const rates = { SSP: 3500, KES: 129.5, TZS: 2600 };
  assert.equal(convertUsdToCurrency(9, 'USD', rates), 9);
  assert.equal(convertUsdToCurrency(9, 'SSP', rates), 31500);
  assert.equal(convertUsdToCurrency(9, 'KES', rates), 1165.5);
  assert.equal(convertUsdToCurrency(9, 'EUR', rates), null);

  assert.equal(formatCurrencyAmount(31500, 'SSP'), '31,500 SSP');
  assert.equal(formatCurrencyAmount(9, 'USD'), '9.00 USD');
});
