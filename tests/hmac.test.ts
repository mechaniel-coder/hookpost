import './setup';
import { signPayload, verifySignature } from '../src/lib/hmac';

describe('HMAC signatures', () => {
  const secret = 'super-secret-key-123';
  const payload = JSON.stringify({ event: 'order.created', orderId: 42 });

  it('signPayload returns sha256=<hex> format', () => {
    const sig = signPayload(payload, secret);
    expect(sig).toMatch(/^sha256=[a-f0-9]{64}$/);
  });

  it('verifySignature returns true for correct signature', () => {
    const sig = signPayload(payload, secret);
    expect(verifySignature(payload, secret, sig)).toBe(true);
  });

  it('verifySignature returns false for wrong secret', () => {
    const sig = signPayload(payload, 'wrong-secret');
    expect(verifySignature(payload, secret, sig)).toBe(false);
  });

  it('verifySignature returns false for tampered payload', () => {
    const sig = signPayload(payload, secret);
    const tampered = payload + ' ';
    expect(verifySignature(tampered, secret, sig)).toBe(false);
  });

  it('two different secrets produce different signatures', () => {
    const sig1 = signPayload(payload, 'secret-a');
    const sig2 = signPayload(payload, 'secret-b');
    expect(sig1).not.toBe(sig2);
  });
});
