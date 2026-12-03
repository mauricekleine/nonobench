import fs from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

function existingFile(path: string) {
  const stat = fs.lstatSync(path, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw new Error(`Expected a regular export file at ${path}`);
  return stat;
}

// Each target's sibling directory stages files on the same filesystem and excludes
// another publisher of that path. Never remove a directory owned by another run.
export function publishExports(sourcePath: string, files: { path: string; document: unknown }[]) {
  const source = fs.realpathSync(sourcePath);
  const databaseFiles = new Set([source, source + "-wal", source + "-shm", source + "-journal"]);
  const stages: { target: string; dir: string; existed: boolean; installed: boolean }[] = [];
  const recoveryDirs = new Set<string>();
  try {
    for (const { path, document } of files) {
      const absolute = resolve(path);
      fs.mkdirSync(dirname(absolute), { recursive: true });
      const target = fs.lstatSync(absolute, { throwIfNoEntry: false })
        ? fs.realpathSync(absolute)
        : join(fs.realpathSync(dirname(absolute)), basename(absolute));
      if (databaseFiles.has(target))
        throw new Error(`Export destination points to a source database file: ${target}`);
      const dir = join(dirname(target), `.${basename(target)}.publishing`);
      fs.mkdirSync(dir);
      const stage = { target, dir, existed: false, installed: false };
      stages.push(stage);
      const prior = existingFile(target);
      stage.existed = !!prior;
      if (prior) fs.copyFileSync(target, join(dir, "previous"));
      fs.writeFileSync(join(dir, "next"), JSON.stringify(document, null, 2), { mode: prior?.mode });
    }

    for (const stage of stages) {
      fs.renameSync(join(stage.dir, "next"), stage.target);
      stage.installed = true;
    }
  } catch (error) {
    const failures: Error[] = [];
    for (const stage of stages.reverse()) {
      if (!stage.installed) continue;
      try {
        if (stage.existed) fs.renameSync(join(stage.dir, "previous"), stage.target);
        else fs.rmSync(stage.target);
      } catch (cause) {
        recoveryDirs.add(stage.dir);
        failures.push(
          new Error(`Could not restore ${stage.target}. Recovery files: ${stage.dir}`, { cause }),
        );
      }
    }
    if (failures.length)
      throw new AggregateError(failures, "Export rollback failed", { cause: error });
    throw error;
  } finally {
    for (const { dir } of stages) {
      if (!recoveryDirs.has(dir)) fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}
