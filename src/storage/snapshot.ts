import { ENGINE_VERSION, SNAPSHOT_LIMIT } from "../engine/protocol";
import type { Workspace } from "./local";

const magic = "SQL-LAB-SNAPSHOT-1\n";
const encoder = new TextEncoder();

async function digest(payload: Blob) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    await payload.arrayBuffer(),
  );
  return [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function packSnapshot(payload: Blob, workspace: Workspace) {
  if (payload.size > SNAPSHOT_LIMIT)
    throw new Error("The backup exceeds the 64 MiB export limit.");
  const header = JSON.stringify({
    engine: ENGINE_VERSION,
    dataset: workspace.dataset,
    version: workspace.version,
    bytes: payload.size,
    sha256: await digest(payload),
  });
  return new Blob([magic, header, "\n", payload], {
    type: "application/octet-stream",
  });
}

export async function unpackSnapshot(file: Blob) {
  if (file.size > SNAPSHOT_LIMIT + 1024)
    throw new Error("The backup exceeds the 64 MiB import limit.");
  const header = await file.slice(0, 1024).text();
  if (!header.startsWith(magic))
    throw new Error("Select a SQL Workbench Lab snapshot.");
  const end = header.indexOf("\n", magic.length);
  if (end < 0) throw new Error("The snapshot header is incomplete.");
  const info = JSON.parse(header.slice(magic.length, end)) as {
    engine?: string;
    bytes?: number;
    sha256?: string;
  };
  if (info.engine !== ENGINE_VERSION)
    throw new Error(
      `The backup requires PGlite ${info.engine ?? "(unknown version)"}.`,
    );
  const payload = file.slice(encoder.encode(header.slice(0, end + 1)).length);
  if (
    !payload.size ||
    payload.size !== info.bytes ||
    (await digest(payload)) !== info.sha256
  ) {
    throw new Error(
      "The snapshot is incomplete or its checksum does not match.",
    );
  }
  return payload;
}
