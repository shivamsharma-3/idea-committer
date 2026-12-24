// Shape checks only. Generate credentials with a secure random source.
export function present(value) {
  return (
    !!value?.trim() &&
    !/change[-_ ]?me|placeholder|replace[-_ ]?me|your[-_]|fixture-only|\$\{/i.test(value)
  );
}

export function strongSecret(value) {
  return present(value) && value.trim().length >= 32 && new Set(value).size >= 10;
}

export function isLoopback(value) {
  try {
    return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(value).hostname);
  } catch {
    return false;
  }
}

export function isHostedOrigin(value) {
  try {
    const u = new URL(value);
    return (
      u.protocol === 'https:' &&
      !isLoopback(value) &&
      (value === u.origin || value === u.origin + '/')
    );
  } catch {
    return false;
  }
}
