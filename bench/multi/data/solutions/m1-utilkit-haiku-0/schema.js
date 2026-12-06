const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const esc = (k) => String(k).replace(/~/g, '~0').replace(/\//g, '~1');

function deepEqual(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  }
  if (isObj(a)) {
    if (!isObj(b)) return false;
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}

function typeMatches(v, t) {
  switch (t) {
    case 'null': return v === null;
    case 'boolean': return typeof v === 'boolean';
    case 'object': return isObj(v);
    case 'array': return Array.isArray(v);
    case 'number': return typeof v === 'number';
    case 'integer': return Number.isInteger(v);
    case 'string': return typeof v === 'string';
    default: return false;
  }
}

function resolveRef(ref, root) {
  if (ref === '#') return root;
  if (!ref.startsWith('#/')) throw new Error(`$ref não suportado: ${ref}`);
  let node = root;
  for (const raw of ref.slice(2).split('/')) {
    let key;
    try {
      key = decodeURIComponent(raw);
    } catch {
      key = raw;
    }
    key = key.replace(/~1/g, '/').replace(/~0/g, '~');
    if (node === null || typeof node !== 'object' || !(key in node)) {
      throw new Error(`$ref não resolvido: ${ref}`);
    }
    node = node[key];
  }
  return node;
}

function valid(sub, inst, root) {
  const tmp = [];
  walk(sub, inst, '', root, tmp);
  return tmp.length === 0;
}

function walk(sch, inst, path, root, errors) {
  if (sch === true) return;
  if (sch === false) {
    errors.push({ path, keyword: 'false', message: 'nenhum valor é aceito' });
    return;
  }
  if (!isObj(sch)) return;
  const err = (keyword, message, p = path) => errors.push({ path: p, keyword, message });

  if (typeof sch.$ref === 'string') walk(resolveRef(sch.$ref, root), inst, path, root, errors);

  if (sch.type !== undefined) {
    const types = Array.isArray(sch.type) ? sch.type : [sch.type];
    if (!types.some((t) => typeMatches(inst, t))) err('type', `tipo esperado: ${types.join(' | ')}`);
  }
  if (Array.isArray(sch.enum) && !sch.enum.some((v) => deepEqual(v, inst))) {
    err('enum', 'valor não está entre os valores permitidos');
  }
  if ('const' in sch && !deepEqual(sch.const, inst)) err('const', 'valor diferente do esperado');

  if (typeof inst === 'number') {
    if (typeof sch.minimum === 'number' && inst < sch.minimum) err('minimum', `deve ser ≥ ${sch.minimum}`);
    if (typeof sch.maximum === 'number' && inst > sch.maximum) err('maximum', `deve ser ≤ ${sch.maximum}`);
    if (typeof sch.exclusiveMinimum === 'number' && inst <= sch.exclusiveMinimum) {
      err('exclusiveMinimum', `deve ser > ${sch.exclusiveMinimum}`);
    }
    if (typeof sch.exclusiveMaximum === 'number' && inst >= sch.exclusiveMaximum) {
      err('exclusiveMaximum', `deve ser < ${sch.exclusiveMaximum}`);
    }
    if (typeof sch.multipleOf === 'number' && sch.multipleOf > 0) {
      const q = inst / sch.multipleOf;
      if (Math.abs(q - Math.round(q)) > 1e-9 * Math.max(1, Math.abs(q))) {
        err('multipleOf', `deve ser múltiplo de ${sch.multipleOf}`);
      }
    }
  }

  if (typeof inst === 'string') {
    const len = [...inst].length;
    if (typeof sch.minLength === 'number' && len < sch.minLength) err('minLength', `mínimo de ${sch.minLength} caracteres`);
    if (typeof sch.maxLength === 'number' && len > sch.maxLength) err('maxLength', `máximo de ${sch.maxLength} caracteres`);
    if (typeof sch.pattern === 'string' && !new RegExp(sch.pattern, 'u').test(inst)) {
      err('pattern', `não casa com o padrão ${sch.pattern}`);
    }
  }

  if (Array.isArray(inst)) {
    if (typeof sch.minItems === 'number' && inst.length < sch.minItems) err('minItems', `mínimo de ${sch.minItems} itens`);
    if (typeof sch.maxItems === 'number' && inst.length > sch.maxItems) err('maxItems', `máximo de ${sch.maxItems} itens`);
    if (sch.uniqueItems === true) {
      let dup = false;
      for (let a = 0; a < inst.length && !dup; a++) {
        for (let b = a + 1; b < inst.length; b++) {
          if (deepEqual(inst[a], inst[b])) {
            dup = true;
            break;
          }
        }
      }
      if (dup) err('uniqueItems', 'itens devem ser únicos');
    }
    const start = Array.isArray(sch.prefixItems) ? sch.prefixItems.length : 0;
    if (Array.isArray(sch.prefixItems)) {
      const pre = Math.min(sch.prefixItems.length, inst.length);
      for (let i = 0; i < pre; i++) walk(sch.prefixItems[i], inst[i], `${path}/${i}`, root, errors);
    }
    if (sch.items !== undefined) {
      for (let i = start; i < inst.length; i++) walk(sch.items, inst[i], `${path}/${i}`, root, errors);
    }
    if (sch.contains !== undefined && !inst.some((item) => valid(sch.contains, item, root))) {
      err('contains', 'nenhum item casa com contains');
    }
  }

  if (isObj(inst)) {
    const props = isObj(sch.properties) ? sch.properties : {};
    for (const k of Object.keys(props)) {
      if (Object.hasOwn(inst, k)) walk(props[k], inst[k], `${path}/${esc(k)}`, root, errors);
    }
    const pats = isObj(sch.patternProperties) ? Object.keys(sch.patternProperties) : [];
    for (const pat of pats) {
      const re = new RegExp(pat, 'u');
      for (const k of Object.keys(inst)) {
        if (re.test(k)) walk(sch.patternProperties[pat], inst[k], `${path}/${esc(k)}`, root, errors);
      }
    }
    if (sch.additionalProperties !== undefined) {
      for (const k of Object.keys(inst)) {
        if (Object.hasOwn(props, k) || pats.some((p) => new RegExp(p, 'u').test(k))) continue;
        const ap = sch.additionalProperties;
        if (ap === false) err('additionalProperties', `propriedade adicional não permitida: ${k}`, `${path}/${esc(k)}`);
        else if (ap !== true) walk(ap, inst[k], `${path}/${esc(k)}`, root, errors);
      }
    }
    if (Array.isArray(sch.required)) {
      for (const k of sch.required) {
        if (!Object.hasOwn(inst, k)) err('required', `propriedade obrigatória ausente: ${k}`);
      }
    }
    const count = Object.keys(inst).length;
    if (typeof sch.minProperties === 'number' && count < sch.minProperties) err('minProperties', `mínimo de ${sch.minProperties} propriedades`);
    if (typeof sch.maxProperties === 'number' && count > sch.maxProperties) err('maxProperties', `máximo de ${sch.maxProperties} propriedades`);
    if (isObj(sch.dependentRequired)) {
      for (const [a, deps] of Object.entries(sch.dependentRequired)) {
        if (!Object.hasOwn(inst, a) || !Array.isArray(deps)) continue;
        for (const b of deps) {
          if (!Object.hasOwn(inst, b)) err('dependentRequired', `"${b}" é obrigatório quando "${a}" existe`);
        }
      }
    }
  }

  if (Array.isArray(sch.allOf)) {
    for (const sub of sch.allOf) walk(sub, inst, path, root, errors);
  }
  if (Array.isArray(sch.anyOf) && !sch.anyOf.some((sub) => valid(sub, inst, root))) {
    err('anyOf', 'não casa com nenhum dos subesquemas');
  }
  if (Array.isArray(sch.oneOf) && sch.oneOf.filter((sub) => valid(sub, inst, root)).length !== 1) {
    err('oneOf', 'deve casar com exatamente um subesquema');
  }
  if (sch.not !== undefined && valid(sch.not, inst, root)) err('not', 'não deve casar com o subesquema');
  if (sch.if !== undefined) {
    if (valid(sch.if, inst, root)) {
      if (sch.then !== undefined) walk(sch.then, inst, path, root, errors);
    } else if (sch.else !== undefined) {
      walk(sch.else, inst, path, root, errors);
    }
  }
}

export function validate(schema, data) {
  const errors = [];
  walk(schema, data, '', schema, errors);
  return { valid: errors.length === 0, errors };
}
