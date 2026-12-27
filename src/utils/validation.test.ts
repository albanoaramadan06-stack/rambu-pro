import test from 'node:test';
import assert from 'node:assert/strict';
import { safePublicPath, validateAuthForm, validateProjectName, validatePrompt } from './validation';

test('validateAuthForm rejects invalid email and short signup password', () => {
  const bad = validateAuthForm({
    mode: 'signup',
    email: 'not-an-email',
    password: '123',
    fullName: '',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.emailError);
  assert.ok(bad.passwordError);
  assert.ok(bad.nameError);
});

test('validateAuthForm accepts valid login and signup inputs', () => {
  assert.equal(
    validateAuthForm({ mode: 'login', email: 'maya@example.com', password: 'secret' }).valid,
    true
  );
  assert.equal(
    validateAuthForm({
      mode: 'signup',
      email: 'maya@example.com',
      password: 'strongpassword',
      fullName: 'Maya Lin',
    }).valid,
    true
  );
});

test('validateProjectName enforces non-empty and max length', () => {
  assert.ok(validateProjectName('   '));
  assert.equal(validateProjectName('My Studio App'), null);
  assert.ok(validateProjectName('x'.repeat(85)));
});

test('validatePrompt requires descriptive input', () => {
  assert.ok(validatePrompt(''));
  assert.ok(validatePrompt('hi'));
  assert.equal(validatePrompt('Build a sleek expense tracker with tabs'), null);
});

test('safePublicPath encodes slug segment safely', () => {
  assert.equal(safePublicPath('my-app-12ab'), '/p/my-app-12ab');
  assert.equal(safePublicPath('bad/slug'), '/p/bad%2Fslug');
});
