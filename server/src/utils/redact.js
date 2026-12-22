export function redactSecrets(input, secrets = []) {
  let text = typeof input === 'string' ? input : String(input ?? '');

  for (const secret of secrets) {
    if (typeof secret !== 'string' || secret.length < 3) continue;
    text = text.split(secret).join('[redacted]');

    const encoded = encodeURIComponent(secret);
    if (encoded !== secret && encoded.length >= 3) {
      text = text.split(encoded).join('[redacted]');
    }
  }

  return text;
}
