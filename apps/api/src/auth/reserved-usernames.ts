/**
 * Nomes de usuário reservados (D-327). Esta é a única lista: o servidor é a autoridade da validação.
 * Inclui nomes institucionais e os identificadores e nomes dos NPCs da Capital (D-317), em ASCII (o Vendedor de
 * receitas é `receitas`; `vendedor_de_receitas` excede o limite de 16 caracteres e já é inválido pelo formato).
 * Ao criar um novo NPC, adicione o nome aqui.
 */
const reservedUsernames: readonly string[] = [
  "admin",
  "suporte",
  "sistema",
  "moderador",
  "ferreiro",
  "mercador",
  "receitas",
];

// A comparação ignora maiúsculas, minúsculas e `_`, para que `Ad_Min` não imite `admin`.
function normalize(username: string): string {
  return username.toLowerCase().replaceAll("_", "");
}

const reservedKeys: ReadonlySet<string> = new Set(reservedUsernames.map(normalize));

export function isReservedUsername(username: string): boolean {
  return reservedKeys.has(normalize(username));
}
