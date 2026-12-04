import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('Android native splash is readiness-driven and does not auto-hide or show a spinner', async () => {
  const config = await read('capacitor.config.ts');
  const release = await read('src/components/StartupSplashRelease.tsx');
  const app = await read('src/App.tsx');

  assert.match(config, /launchAutoHide:\s*false/);
  assert.match(config, /launchFadeOutDuration:\s*180/);
  assert.match(config, /showSpinner:\s*false/);
  assert.match(release, /!Capacitor\.isNativePlatform\(\)/);
  assert.match(release, /document\.fonts\.ready/);
  assert.match(release, /MAX_NATIVE_SPLASH_WAIT_MS = 2200/);
  assert.match(release, /setTimeout\(releaseAfterPaint, MAX_NATIVE_SPLASH_WAIT_MS\)/);
  assert.match(release, /requestAnimationFrame\([\s\S]*requestAnimationFrame\(/);
  assert.match(release, /SplashScreen\.hide\(\)/);
  assert.match(release, /released\.current/);
  assert.match(app, /<AuthProvider>[\s\S]*<StartupSplashRelease \/>/);
});

test('auth startup settles on auth events and handles session-read failure without stale overwrite', async () => {
  const auth = await read('src/contexts/AuthContext.tsx');

  assert.match(auth, /authEventReceived = true/);
  assert.match(auth, /authBootstrapTimer[\s\S]*?\}, 3000\)/);
  assert.match(auth, /authReadTimedOut/);
  assert.match(auth, /clearAuthBootstrapTimer\(\)/);
  assert.match(auth, /setLoading\(false\);[\s\S]*startUserSync/);
  assert.match(auth, /if \(!active \|\| authEventReceived \|\| authReadTimedOut\) return/);
  assert.match(auth, /getSession\(\)[\s\S]*\.catch\(\(\) => \{/);
  assert.match(auth, /setGuest\(true\);[\s\S]*setLoading\(false\)/);
  assert.match(auth, /active = false;[\s\S]*unsubscribe\(\)/);
});

test('splash plugin dependency is present in the package manifest and lockfile', async () => {
  const manifest = JSON.parse(await read('package.json'));
  const lock = JSON.parse(await read('package-lock.json'));

  assert.equal(manifest.dependencies['@capacitor/splash-screen'], '^8.0.2');
  assert.equal(lock.packages[''].dependencies['@capacitor/splash-screen'], '^8.0.2');
  assert.equal(lock.packages['node_modules/@capacitor/splash-screen'].version, '8.0.2');
});
