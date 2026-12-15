import { openDB } from "idb";
import type { DBSchema, IDBPDatabase, IDBPObjectStore } from "idb";
import type {
  ChangeSet,
  FileWrite,
  StorageBackend,
  StorageEntry,
} from "@electric-sql/pglite/memfs-frontend";

// One IndexedDB database per generation. A path's header precedes all its
// numbered blocks in compound key order. Directory paths precede children.
const blockSize = 256 * 1024;
type Header =
  { kind: "dir"; path: string } | { kind: "file"; path: string; size: number };
interface Storage extends DBSchema {
  entries: { key: [string, number]; value: Header | Uint8Array };
}
type Store = IDBPObjectStore<Storage, ["entries"], "entries", "readwrite">;
const through = (path: string, first = 0) =>
  IDBKeyRange.bound([path, first], [path, Infinity]);

async function writeFile(store: Store, file: FileWrite) {
  const { path, size, full, chunks, truncate } = file;
  if (full) await store.delete(through(path));
  else if (truncate)
    await store.delete(through(path, Math.ceil(size / blockSize)));
  await store.put({ kind: "file", path, size }, [path, -1]);
  const changes = new Map<number, Uint8Array>();
  async function block(index: number) {
    let data = changes.get(index);
    if (!data) {
      const existing = full ? undefined : await store.get([path, index]);
      data = new Uint8Array(Math.min(blockSize, size - index * blockSize));
      if (existing instanceof Uint8Array)
        data.set(existing.subarray(0, data.length));
      changes.set(index, data);
    }
    return data;
  }
  for (const chunk of chunks) {
    let offset = 0;
    while (offset < chunk.data.length) {
      const position = chunk.at + offset;
      if (position >= size) throw new Error("Invalid database block offset.");
      const data = await block(Math.floor(position / blockSize));
      const start = position % blockSize;
      const length = Math.min(data.length - start, chunk.data.length - offset);
      data.set(chunk.data.subarray(offset, offset + length), start);
      offset += length;
    }
  }
  // A shortened tail must stay zero if the file is later extended.
  if (!full && truncate && size % blockSize)
    await block(Math.floor(size / blockSize));
  for (const [index, data] of changes) await store.put(data, [path, index]);
}

export class BlockStorage implements StorageBackend {
  private db!: IDBPDatabase<Storage>;
  constructor(
    private readonly name: string,
    private readonly fresh: boolean,
  ) {}
  async init() {
    this.db = await openDB<Storage>("/pglite/" + this.name, 1, {
      upgrade(db) {
        db.createObjectStore("entries");
      },
    });
  }
  async *load(): AsyncIterable<StorageEntry> {
    const tx = this.db.transaction("entries");
    const [keys, values] = await Promise.all([
      tx.store.getAllKeys(),
      tx.store.getAll(),
    ]);
    await tx.done;
    if (this.fresh && keys.length)
      throw new Error("This storage generation already exists.");
    if (
      !this.fresh &&
      !keys.some(([path, i]) => path === "/PG_VERSION" && i === -1)
    )
      throw new Error(
        "The stored database is incomplete. Restore a snapshot or reset this workspace.",
      );
    for (let i = 0; i < values.length; i++) {
      const entry = values[i];
      if (entry instanceof Uint8Array)
        throw new Error("Missing database file header.");
      if (entry.kind === "dir") {
        yield entry;
        continue;
      }
      const data = new Uint8Array(entry.size);
      while (keys[i + 1]?.[0] === entry.path) {
        const index = keys[++i][1];
        const bytes = values[i];
        if (!(bytes instanceof Uint8Array))
          throw new Error("Invalid database block.");
        data.set(bytes, index * blockSize);
      }
      yield { kind: "file", path: entry.path, data };
    }
  }
  async apply({ ops, files }: ChangeSet) {
    const tx = this.db.transaction("entries", "readwrite", {
      durability: "strict",
    });
    try {
      for (const { op, path } of ops) {
        if (op === "mkdir")
          await tx.store.put({ kind: "dir", path }, [path, -1]);
        else {
          await tx.store.delete(through(path, -1));
          // Descendant paths start with '/', directly before '0' in key order.
          await tx.store.delete(
            IDBKeyRange.bound([path + "/"], [path + "0"], false, true),
          );
        }
      }
      for (const group of [files.wal, files.data, files.control]) {
        await Promise.all(group.map((file) => writeFile(tx.store, file)));
      }
      await tx.done;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        /* A rejected request can already have aborted it. */
      }
      await tx.done.catch(() => undefined);
      throw error;
    }
  }
  async close() {
    this.db?.close();
  }
}
