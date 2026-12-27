import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeProjectReadiness } from './projectStatus';

const CONFIG = {
  projectId: 'my-proj-123',
  authDomain: 'my-proj-123.firebaseapp.com',
  firestoreDatabaseId: 'db-main',
  storageBucket: 'my-proj-123.firebasestorage.app',
};

test('analyzeProjectReadiness detects empty project honestly without false ready badges', () => {
  const report = analyzeProjectReadiness(
    { code_html: '', is_published: false, slug: null },
    CONFIG
  );
  assert.equal(report.workspaceConnected, true);
  assert.equal(report.readyCount, 1); // Only Workspace Firebase
  assert.equal(report.checks.find((c) => c.id === 'hosting')?.state, 'missing');
  assert.equal(report.checks.find((c) => c.id === 'auth')?.state, 'missing');
  assert.equal(report.checks.find((c) => c.id === 'firestore_realtime')?.state, 'missing');
  assert.equal(report.checks.find((c) => c.id === 'pwa_apk')?.state, 'missing');
});

test('analyzeProjectReadiness rejects fake api/payment words and flags real external HTTPS fetch + Firestore orders hook 8 of 8', () => {
  const fakeHtml = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body><script>
    GoogleAuthProvider; signInWithPopup; createUserWithEmailAndPassword;
    getFirestore; onSnapshot(q, () => {});
    getStorage; uploadBytes;
    const payment = 'checkout';
    const url = '/api/mock';
  </script></body></html>`;
  const fakeReport = analyzeProjectReadiness(
    { code_html: fakeHtml, is_published: true, slug: 'fake-app' },
    CONFIG
  );
  assert.equal(fakeReport.checks.find((c) => c.id === 'api')?.state, 'needs_action');
  assert.equal(fakeReport.checks.find((c) => c.id === 'payments')?.state, 'needs_action');

  const realHtml = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body><script>
    GoogleAuthProvider; signInWithPopup; createUserWithEmailAndPassword;
    getFirestore; onSnapshot(q, () => {});
    getStorage; uploadBytes;
    fetch('https://api.open-meteo.com/v1/forecast?latitude=0&longitude=0');
    const provider = 'mobile money checkout';
    addDoc(collection(db, 'orders'), {});
    navigator.serviceWorker.register('./sw.js');
  </script></body></html>`;
  const realReport = analyzeProjectReadiness(
    { code_html: realHtml, is_published: true, slug: 'pulse-app' },
    CONFIG
  );
  assert.equal(realReport.readyCount, 8);
  assert.equal(realReport.totalCount, 8);
});
