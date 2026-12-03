// Documentos têm status "draft" ou "published".
// REGRA: documento publicado só pode ser editado por quem também tem doc:publish
// (além da permissão normal de escrita). Rascunho não tem essa exigência extra.
export function createDb(seed = { projects: [], documents: [] }) {
  const projects = new Map(seed.projects.map((p) => [p.id, { ...p }]));
  const documents = new Map(seed.documents.map((d) => [d.id, { ...d }]));
  let n = projects.size + documents.size;
  return {
    projects,
    documents,
    nextId: (prefix) => `${prefix}-${++n}`,
  };
}
