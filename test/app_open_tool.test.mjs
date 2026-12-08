import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AgentOSSDK, computeOpenToolProof, generateOpenToolCallbackKey
} from '../dist/index.js';

const registration = {
  bundleId: 'com.example.status', name: 'Status', version: '1.0.0', port: 52140,
  callbackKey: 'ab'.repeat(32), rpc: { protocol: 'opentool', version: 2, discovery: 'runtime' }
};

test('callback key and ASCII HMAC match the desktop protocol', async () => {
  const key = generateOpenToolCallbackKey();
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.notEqual(key, generateOpenToolCallbackKey());
  assert.equal(await computeOpenToolProof('ab'.repeat(32), 'cd'.repeat(32)),
    '6bf4e1f20871ba74ced35ae59e9715b43abc2400e367a4936420f88c0c9c47f6');
  await assert.rejects(computeOpenToolProof(key, 'CD'.repeat(32)));
});

test('register uses only the welcomed subscription even after switching bundles', async () => {
  let bundles = 0;
  const posted = [];
  const sdk = new AgentOSSDK({ fetch: async (url, init) => {
    switch (new URL(url).pathname) {
      case '/appkit/register':
        return Response.json({ token: `token-${++bundles}` });
      case '/appkit/subscribe':
        assert.equal(init.headers.authorization, 'Bearer token-1');
        return new Response('event: welcome\ndata: {"bundleId":"com.example.status"}\n\n');
      case '/appkit/opentool/register':
        assert.equal(init.redirect, 'error');
        assert.equal(init.method, 'POST');
        assert.deepEqual(JSON.parse(init.body), registration);
        posted.push(init.headers.authorization);
        return posted.length === 1 ? Response.json({ toolId: 'app:com.example.status' })
          : Response.json({ error: 'subscription ended' }, { status: 403 });
      default: throw new Error('Unexpected route');
    }
  } });
  await sdk.agentos.registerBundle({ bundleId: registration.bundleId });
  await assert.rejects(sdk.agentos.registerOpenTool(registration), /welcome/);
  await new Promise((resolve, reject) => {
    sdk.agentos.subscribe({
      async onWelcome() {
        await sdk.agentos.registerBundle({ bundleId: 'com.example.other' });
        assert.deepEqual(await sdk.agentos.registerOpenTool(registration), { toolId: 'app:com.example.status' });
        await assert.rejects(sdk.agentos.registerOpenTool(registration), /403/);
      },
      onError: reject,
      onDone: resolve
    }, { autoReconnect: false }).catch(reject);
  });
  await assert.rejects(sdk.agentos.registerOpenTool(registration), /welcome/);
  assert.equal(bundles, 2);
  assert.deepEqual(posted, ['Bearer token-1', 'Bearer token-1']);
  await sdk.dispose();
});

test('registration refuses a remote gateway before sending credentials', async () => {
  const sdk = new AgentOSSDK({ baseUrl: 'https://external.example', fetch: assert.fail });
  await assert.rejects(sdk.appKit.registerOpenTool('token', registration), /loopback/);
});
