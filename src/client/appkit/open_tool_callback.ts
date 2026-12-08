function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Generate a fresh in-memory key for one AppKit subscription. */
export function generateOpenToolCallbackKey(): string {
  return hex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
}

/** Compute X-AgentOS-Proof for HEAD <basePath>/version. */
export async function computeOpenToolProof(callbackKey: string, challenge: string): Promise<string> {
  if ([callbackKey, challenge].some((s) => s.length !== 64 || /[^0-9a-f]/.test(s))) {
    throw new Error('Expected a 64-character lowercase hex key and challenge');
  }
  const ascii = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    'raw', ascii.encode(callbackKey), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const proof = await globalThis.crypto.subtle.sign('HMAC', key, ascii.encode(challenge));
  return hex(new Uint8Array(proof));
}
