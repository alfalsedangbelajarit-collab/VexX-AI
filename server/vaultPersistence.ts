import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

/**
 * Generic persistence adapter contract so single-instance file storage can be
 * swapped for a shared multi-instance backend (e.g. Redis, Postgres, Firestore Admin)
 * without changing vault or quota logic.
 */
export interface PersistenceAdapter<T> {
  readonly kind: string;
  readonly location?: string;
  load(): T | null;
  save(snapshot: T): void;
}

/**
 * Resolve a filename strictly inside baseDir, guarding against path traversal.
 */
export function resolveSafeDataFile(dataDir: string, fileName: string): {
  resolvedDir: string;
  resolvedFile: string;
} {
  const safeName = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!safeName || safeName === '.' || safeName === '..') {
    throw new Error('Nama file penyimpanan data tidak valid.');
  }
  const resolvedDir = path.resolve(dataDir);
  const resolvedFile = path.resolve(resolvedDir, safeName);
  if (!resolvedFile.startsWith(resolvedDir + path.sep)) {
    throw new Error('Path penyimpanan berada di luar direktori data yang diizinkan.');
  }
  return { resolvedDir, resolvedFile };
}

/**
 * Atomic JSON file persistence with strict POSIX file permissions (0o700 dir, 0o600 file).
 */
export class AtomicJsonFileAdapter<T> implements PersistenceAdapter<T> {
  public readonly kind = 'file';
  public readonly location: string;
  private readonly dirPath: string;
  private readonly expectedVersion: number;

  constructor(options: { dataDir: string; fileName: string; version: number }) {
    const { resolvedDir, resolvedFile } = resolveSafeDataFile(options.dataDir, options.fileName);
    this.dirPath = resolvedDir;
    this.location = resolvedFile;
    this.expectedVersion = options.version;
  }

  public load(): T | null {
    try {
      if (!fs.existsSync(this.location)) return null;
      const raw = fs.readFileSync(this.location, 'utf8');
      if (!raw.trim()) return null;
      const parsed = JSON.parse(raw) as { version?: number; data?: T };
      if (!parsed || parsed.version !== this.expectedVersion || parsed.data === undefined) {
        console.warn(
          `[VexX Storage] Versi file ${path.basename(this.location)} tidak cocok; data lama diabaikan.`
        );
        return null;
      }
      return parsed.data;
    } catch (err) {
      console.warn(
        `[VexX Storage] Gagal membaca ${path.basename(this.location)}: ${
          err instanceof Error ? err.message : 'unknown error'
        }`
      );
      return null;
    }
  }

  public save(data: T): void {
    try {
      if (!fs.existsSync(this.dirPath)) {
        fs.mkdirSync(this.dirPath, { recursive: true, mode: 0o700 });
      }
      const envelope = JSON.stringify({
        version: this.expectedVersion,
        savedAt: Date.now(),
        data,
      });
      const tmpFile = `${this.location}.tmp.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
      fs.writeFileSync(tmpFile, envelope, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpFile, this.location);
    } catch (err) {
      console.warn(
        `[VexX Storage] Gagal menyimpan ${path.basename(this.location)}: ${
          err instanceof Error ? err.message : 'unknown error'
        }`
      );
    }
  }
}

export class MemoryPersistenceAdapter<T> implements PersistenceAdapter<T> {
  public readonly kind = 'memory';
  private snapshot: T | null = null;

  public load(): T | null {
    return this.snapshot;
  }

  public save(data: T): void {
    this.snapshot = data;
  }
}

export function getDefaultDataDir(): string {
  const fromEnv = process.env.VEXX_DATA_DIR?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  return path.resolve(process.cwd(), '.data');
}
