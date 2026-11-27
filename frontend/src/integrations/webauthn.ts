/**
 * Passkeys (WebAuthn) between the browser and the CRM.
 *
 * The CRM sends the ceremony options as JSON with every binary field in
 * base64url (go-webauthn's encoding) and expects the credential back the same
 * way. Browsers want ArrayBuffers in and give ArrayBuffers out, so these
 * helpers convert at the edge. They are written out by hand rather than
 * relying on PublicKeyCredential.parse*FromJSON / toJSON, which older Safari
 * and Firefox releases still lack.
 */

type Json = Record<string, unknown>;

export function base64urlToBuffer(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export function bufferToBase64url(buffer: ArrayBuffer | ArrayBufferView): string {
  const bytes =
    buffer instanceof ArrayBuffer
      ? new Uint8Array(buffer)
      : new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Whether this browser can use passkeys at all. */
export function passkeysSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential === 'function' &&
    typeof navigator !== 'undefined' &&
    !!navigator.credentials
  );
}

function descriptors(list: unknown): PublicKeyCredentialDescriptor[] | undefined {
  if (!Array.isArray(list)) return undefined;
  return list.map((item: Json) => ({
    type: 'public-key',
    id: base64urlToBuffer(String(item.id)),
    ...(Array.isArray(item.transports)
      ? { transports: item.transports as AuthenticatorTransport[] }
      : {}),
  }));
}

export function toCreationOptions(json: Json): PublicKeyCredentialCreationOptions {
  const user = json.user as Json;
  return {
    ...(json as unknown as PublicKeyCredentialCreationOptions),
    challenge: base64urlToBuffer(String(json.challenge)),
    user: {
      id: base64urlToBuffer(String(user.id)),
      name: String(user.name ?? ''),
      displayName: String(user.displayName ?? user.name ?? ''),
    },
    excludeCredentials: descriptors(json.excludeCredentials),
  };
}

export function toRequestOptions(json: Json): PublicKeyCredentialRequestOptions {
  return {
    ...(json as unknown as PublicKeyCredentialRequestOptions),
    challenge: base64urlToBuffer(String(json.challenge)),
    allowCredentials: descriptors(json.allowCredentials),
  };
}

/** The credential as the CRM reads it. */
export function credentialToJSON(credential: PublicKeyCredential): Json {
  const response = credential.response;
  const out: Json = {
    id: credential.id,
    rawId: bufferToBase64url(credential.rawId),
    type: credential.type,
    clientExtensionResults: credential.getClientExtensionResults?.() ?? {},
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
  };
  if ('attestationObject' in response) {
    const attestation = response as AuthenticatorAttestationResponse;
    out.response = {
      clientDataJSON: bufferToBase64url(attestation.clientDataJSON),
      attestationObject: bufferToBase64url(attestation.attestationObject),
      transports: attestation.getTransports?.() ?? [],
    };
  } else {
    const assertion = response as AuthenticatorAssertionResponse;
    out.response = {
      clientDataJSON: bufferToBase64url(assertion.clientDataJSON),
      authenticatorData: bufferToBase64url(assertion.authenticatorData),
      signature: bufferToBase64url(assertion.signature),
      userHandle: assertion.userHandle ? bufferToBase64url(assertion.userHandle) : undefined,
    };
  }
  return out;
}

/** The browser could not or would not produce a passkey. */
export class PasskeyCancelled extends Error {
  constructor(message = 'The passkey request was cancelled.') {
    super(message);
    this.name = 'PasskeyCancelled';
  }
}

function unwrap(error: unknown): never {
  // NotAllowedError covers both "the person cancelled" and "timed out";
  // neither is worth more than a calm message.
  if (error instanceof DOMException && error.name === 'NotAllowedError') {
    throw new PasskeyCancelled();
  }
  if (error instanceof DOMException && error.name === 'InvalidStateError') {
    throw new PasskeyCancelled('This device already holds a passkey for your account.');
  }
  throw error;
}

/** Runs a sign-in or confirmation ceremony; returns the credential as JSON. */
export async function getPasskey(publicKey: Json, signal?: AbortSignal): Promise<Json> {
  if (!passkeysSupported()) throw new PasskeyCancelled('This browser does not support passkeys.');
  let credential: Credential | null;
  try {
    credential = await navigator.credentials.get({
      publicKey: toRequestOptions(publicKey),
      signal,
    });
  } catch (error) {
    unwrap(error);
  }
  if (!credential) throw new PasskeyCancelled();
  return credentialToJSON(credential as PublicKeyCredential);
}

/** Runs a registration ceremony; returns the new credential as JSON. */
export async function createPasskey(publicKey: Json, signal?: AbortSignal): Promise<Json> {
  if (!passkeysSupported()) throw new PasskeyCancelled('This browser does not support passkeys.');
  let credential: Credential | null;
  try {
    credential = await navigator.credentials.create({
      publicKey: toCreationOptions(publicKey),
      signal,
    });
  } catch (error) {
    unwrap(error);
  }
  if (!credential) throw new PasskeyCancelled();
  return credentialToJSON(credential as PublicKeyCredential);
}
