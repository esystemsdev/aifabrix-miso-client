import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { createPrivateKey, type KeyObject } from "node:crypto";
import { BootstrapError } from "./types";

export const SIGNING_KEY_PATH = "/mnt/miso-key/signing-key.pem";

/** Read through one descriptor, without following a symlink or retaining key bytes. */
export async function readSigningKey(
  path = SIGNING_KEY_PATH,
): Promise<KeyObject> {
  let file;
  try {
    file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const stat = await file.stat();
    if (
      !stat.isFile() ||
      stat.mode & 0o077 ||
      !(stat.mode & 0o400) ||
      stat.uid !== process.getuid?.() ||
      stat.size > 16384
    )
      throw new BootstrapError("signing_key_unavailable");
    const material = await file.readFile();
    try {
      return parseKey(material);
    } finally {
      material.fill(0);
    }
  } catch (error) {
    if (error instanceof BootstrapError) throw error;
    throw new BootstrapError(
      (error as NodeJS.ErrnoException)?.code === "ENOENT"
        ? "signing_key_missing"
        : "signing_key_unavailable",
    );
  } finally {
    await file?.close().catch(() => undefined);
  }
}

function parseKey(material: Buffer): KeyObject {
  try {
    if (!material.toString("ascii").startsWith("-----BEGIN PRIVATE KEY-----"))
      throw new Error();
    const key = createPrivateKey({
      key: material,
      format: "pem",
      type: "pkcs8",
    });
    if (
      key.asymmetricKeyType !== "ec" ||
      key.asymmetricKeyDetails?.namedCurve !== "prime256v1"
    )
      throw new Error();
    return key;
  } catch {
    throw new BootstrapError("signing_key_invalid");
  }
}
