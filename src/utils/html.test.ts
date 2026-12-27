import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countCodeLines,
  extractHtmlTitle,
  isValidHtmlDocument,
  stripMarkdownFences,
} from './html';

test('stripMarkdownFences removes html fenced block cleanly', () => {
  const raw = '```html\n<!DOCTYPE html><html><head></head><body><h1>Hi</h1></body></html>\n```';
  assert.equal(
    stripMarkdownFences(raw),
    '<!DOCTYPE html><html><head></head><body><h1>Hi</h1></body></html>'
  );
});

test('stripMarkdownFences removes surrounding prose and extracts document', () => {
  const raw =
    'Here is your app:\n```html\n<!DOCTYPE html><html><body><p>Ready</p></body></html>\n```\nEnjoy!';
  assert.equal(
    stripMarkdownFences(raw),
    '<!DOCTYPE html><html><body><p>Ready</p></body></html>'
  );
});

test('stripMarkdownFences handles raw unfenced html with preamble', () => {
  const raw = 'Sure!\n<!DOCTYPE html><html><body>Main</body></html>\nLet me know.';
  assert.equal(
    stripMarkdownFences(raw),
    '<!DOCTYPE html><html><body>Main</body></html>'
  );
});

test('isValidHtmlDocument detects valid and invalid documents', () => {
  assert.equal(isValidHtmlDocument('<!DOCTYPE html><html><body>Hello</body></html>'), true);
  assert.equal(isValidHtmlDocument('plain text only'), false);
  assert.equal(isValidHtmlDocument(''), false);
});

test('extractHtmlTitle reads document title tag', () => {
  assert.equal(
    extractHtmlTitle('<html><head><title>VaultPay Wallet</title></head></html>'),
    'VaultPay Wallet'
  );
  assert.equal(extractHtmlTitle('<html><body>No title</body></html>'), null);
});

test('countCodeLines counts newline-delimited lines', () => {
  assert.equal(countCodeLines(''), 0);
  assert.equal(countCodeLines('a\nb\nc'), 3);
});
