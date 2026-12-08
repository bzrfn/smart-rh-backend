/** Remove common explicit credentials before they enter chat state or tickets. */
export function redactMaxSecrets(value: string) {
  return value
    .replace(/\b(?:Bearer\s+)?eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/gi, '[credencial omitida]')
    .replace(/\b(password|contrase[nñ]a|AWS_SECRET_ACCESS_KEY|api[_ -]?key|clave privada|c[oó]digo (?:de acceso|de verificaci[oó]n|2fa))\s*(?::|=|\bes\b)\s*("[^"\n]+"|'[^'\n]+'|[^\s,;]+)/gi,
      (match, label, value) => /^(?:no|incorrect[oa]|inv[aá]lid[oa]|vencid[oa]|olvidad[oa]|requerid[oa]|nuev[oa])$/i.test(value) ? match : `${label}: [dato omitido]`);
}
