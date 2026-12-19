// Configured email addresses use ASCII. Fold letters without mapping Unicode lookalikes.
export function canonicalEmail(email: string): string {
  return email.replace(/[A-Z]/g, letter => letter.toLowerCase());
}
