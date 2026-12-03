import * as Crypto from "expo-crypto";

/** Nonce for a send; Flackle echoes it back in message_ack. Numeric, like Discord-style clients use. */
export function newNonce(): string {
  const bytes = Crypto.getRandomBytes(6);
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  return (BigInt(Date.now()) * 1_000_000n + (n % 1_000_000n)).toString();
}

export const pendingId = (nonce: string) => `pending-${nonce}`;
export const isPendingId = (id: string) => id.startsWith("pending-");
