import { describe, expect, it } from 'vitest';
import {
  base64urlToBuffer,
  bufferToBase64url,
  credentialToJSON,
  toCreationOptions,
  toRequestOptions,
} from './webauthn';

describe('webauthn encoding', () => {
  it('round-trips base64url without padding', () => {
    for (const bytes of [[], [0], [251, 255], [1, 2, 3, 4, 5], [62, 63, 255, 254]]) {
      const encoded = bufferToBase64url(new Uint8Array(bytes));
      expect(encoded).not.toMatch(/[+/=]/);
      expect(Array.from(new Uint8Array(base64urlToBuffer(encoded)))).toEqual(bytes);
    }
    expect(bufferToBase64url(new Uint8Array([251, 255]))).toBe('-_8');
  });

  it('turns the CRM options into what the browser expects', () => {
    const creation = toCreationOptions({
      challenge: 'AQID',
      rp: { id: 'client.xfiv.com', name: 'XFIV' },
      user: { id: 'BAUG', name: 'a@b.c', displayName: 'A' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      excludeCredentials: [{ type: 'public-key', id: 'BwgJ', transports: ['internal'] }],
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    expect(new Uint8Array(creation.challenge as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]));
    expect(new Uint8Array(creation.user.id as ArrayBuffer)).toEqual(new Uint8Array([4, 5, 6]));
    expect(new Uint8Array(creation.excludeCredentials![0]!.id as ArrayBuffer)).toEqual(
      new Uint8Array([7, 8, 9]),
    );
    expect(creation.rp.id).toBe('client.xfiv.com');

    const request = toRequestOptions({ challenge: 'AQID', rpId: 'client.xfiv.com' });
    expect(request.allowCredentials).toBeUndefined();
    expect(request.rpId).toBe('client.xfiv.com');
  });

  it('encodes an assertion the way the CRM reads it', () => {
    const buf = (...b: number[]) => new Uint8Array(b).buffer;
    const credential = {
      id: 'AQ',
      rawId: buf(1),
      type: 'public-key',
      authenticatorAttachment: 'platform',
      getClientExtensionResults: () => ({}),
      response: {
        clientDataJSON: buf(2),
        authenticatorData: buf(3),
        signature: buf(4),
        userHandle: buf(5),
      },
    } as unknown as PublicKeyCredential;
    expect(credentialToJSON(credential)).toEqual({
      id: 'AQ',
      rawId: 'AQ',
      type: 'public-key',
      clientExtensionResults: {},
      authenticatorAttachment: 'platform',
      response: {
        clientDataJSON: 'Ag',
        authenticatorData: 'Aw',
        signature: 'BA',
        userHandle: 'BQ',
      },
    });
  });
});
