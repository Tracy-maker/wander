import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, relative, resolve } from 'node:path';

// A synthetic marker, not a real credential. CI compiles with it in the former
// client-side provider variables, so accidentally reviving such a read fails.
const marker = 'wanderwhiz_ci_provider_credential_canary';

export async function verifyClientBuild(directory: string): Promise<void> {
  const files = await readdir(directory, { recursive: true, withFileTypes: true });
  const artifacts = files.filter(file => file.isFile() && /\.(js|map|html|json)$/.test(file.name));
  if (!artifacts.some(file => file.name.endsWith('.js'))) {
    throw new Error('No browser JavaScript build to verify');
  }
  for (const artifact of artifacts) {
    const path = join(artifact.parentPath, artifact.name);
    if ((await readFile(path, 'utf8')).includes(marker)) {
      throw new Error(`A synthetic private provider credential was included in ${relative(directory, path)}`);
    }
  }
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  await verifyClientBuild(resolve('build'));
  console.log('Verified browser artifacts contain no synthetic private provider credential.');
}
