import { isAbsolute, normalize, resolve } from 'path';

export function getRuntimeDataRoot() {
  const configured = process.env.APP_RUNTIME_DATA_DIR?.trim();
  if (!configured) {
    return process.cwd();
  }

  const normalized = normalize(configured);
  return isAbsolute(normalized) ? normalized : resolve(process.cwd(), normalized);
}

export function resolveRuntimeDataPath(...segments: string[]) {
  return resolve(getRuntimeDataRoot(), ...segments);
}

export function resolveUploadsPath(...segments: string[]) {
  return resolveRuntimeDataPath('uploads', ...segments);
}

export function resolveConfiguredRuntimePath(
  configuredPath: string | null | undefined,
  ...fallbackSegments: string[]
) {
  const trimmed = configuredPath?.trim();
  if (trimmed) {
    const normalized = normalize(trimmed);
    return isAbsolute(normalized)
      ? normalized
      : resolve(getRuntimeDataRoot(), normalized);
  }

  return resolveRuntimeDataPath(...fallbackSegments);
}
