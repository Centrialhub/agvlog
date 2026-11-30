export function normalizePortalCnpj(value: string): string {
  const cnpj = value.trim().replace(/[.\/\-\s]/g, '');
  if (!/^\d{14}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) throw new Error('Informe os 14 números do CNPJ.');
  return cnpj;
}
export function portalCnpjLoginEmail(value: string): string {
  return `${normalizePortalCnpj(value)}@cliente.agvlog.invalid`;
}
export function validatePortalNewPassword(password: string, cnpj: string): void {
  if (password.length < 8 || !password.trim() || new TextEncoder().encode(password).length > 72
    || password === cnpj || password === cnpj.slice(0, 4)) {
    throw new Error('Crie uma senha diferente do CNPJ, com pelo menos 8 caracteres (máximo de 72 bytes).');
  }
}
