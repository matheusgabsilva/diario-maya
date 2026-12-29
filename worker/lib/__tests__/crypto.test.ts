import { describe, expect, it } from "vitest";
import {
  hashPin,
  normalizeMemberName,
  signSessionToken,
  timingSafeEqualBytes,
  verifyPin,
  verifySessionToken,
} from "../crypto.ts";

describe("crypto", () => {
  it("hashes and verifies a PIN correctly", async () => {
    const { hashHex, saltHex } = await hashPin("1234");
    expect(hashHex).toHaveLength(64);
    expect(saltHex).toHaveLength(32);
    expect(await verifyPin("1234", hashHex, saltHex)).toBe(true);
    expect(await verifyPin("9999", hashHex, saltHex)).toBe(false);
  });

  it("signs and verifies session tokens, rejecting tampered or expired tokens", async () => {
    const secret = "test-secret-with-at-least-16-chars";
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = await signSessionToken({ uid: 7, role: "admin", exp }, secret);

    const verified = await verifySessionToken(token, secret);
    expect(verified).toEqual({ uid: 7, role: "admin", exp });

    // Tampered signature
    const tampered = `${token.slice(0, -2)}xx`;
    expect(await verifySessionToken(tampered, secret)).toBeNull();

    // Expired token
    const expired = await signSessionToken({ uid: 7, role: "family", exp: exp - 7200 }, secret);
    expect(await verifySessionToken(expired, secret)).toBeNull();
  });

  it("normalizes member names ignoring accents, case and extra spaces", () => {
    expect(normalizeMemberName("  João   Gabriel ")).toBe("joao gabriel");
    expect(normalizeMemberName("JOÃO GABRIEL")).toBe("joao gabriel");
    expect(normalizeMemberName("Ana-Cláudia")).toBe("ana-claudia");
  });

  it("compares byte arrays in constant time", () => {
    expect(timingSafeEqualBytes(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3]))).toBe(true);
    expect(timingSafeEqualBytes(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4]))).toBe(false);
    expect(timingSafeEqualBytes(new Uint8Array([1, 2]), new Uint8Array([1, 2, 3]))).toBe(false);
  });
});
