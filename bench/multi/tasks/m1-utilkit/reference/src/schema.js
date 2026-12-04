// Validador de um subconjunto de JSON Schema (2020-12), com erros por JSON Pointer.

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v;
}

export function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return a === b;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  if (isObject(a) && isObject(b)) {
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}

const escapePointer = s => String(s).replace(/~/g, '~0').replace(/\//g, '~1');
const unescapePointer = s => s.replace(/~1/g, '/').replace(/~0/g, '~');

function resolveRef(root, ref) {
  if (ref === '#') return root;
  if (!ref.startsWith('#/')) throw new Error(`$ref não suportado: ${ref}`);
  let cur = root;
  for (const raw of ref.slice(2).split('/')) {
    const key = unescapePointer(decodeURIComponent(raw));
    if (cur === null || typeof cur !== 'object' || !(key in cur)) throw new Error(`$ref não encontrado: ${ref}`);
    cur = cur[key];
  }
  return cur;
}

function matchesType(t, v) {
  const actual = typeOf(v);
  if (t === actual) return true;
  return t === 'number' && actual === 'integer';
}

function isMultiple(v, d) {
  const q = v / d;
  return Math.abs(q - Math.round(q)) < 1e-9;
}

const codePoints = s => [...s].length;

function check(schema, data, path, ctx, errors) {
  if (schema === true) return;
  if (schema === false) { errors.push({ path, keyword: 'false', message: 'nenhum valor é permitido' }); return; }
  if (!isObject(schema)) throw new TypeError('schema inválido');
  const err = (keyword, message) => errors.push({ path, keyword, message });
  const sub = (s, d, p) => { const e = []; check(s, d, p, ctx, e); return e; };

  if (schema.$ref !== undefined) {
    if (ctx.depth > 200) throw new Error('recursão de $ref muito profunda');
    ctx.depth++;
    check(resolveRef(ctx.root, schema.$ref), data, path, ctx, errors);
    ctx.depth--;
  }
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some(t => matchesType(t, data))) err('type', `esperado ${types.join(' ou ')}`);
  }
  if (schema.enum !== undefined && !schema.enum.some(e => deepEqual(e, data))) err('enum', 'valor fora do enum');
  if (schema.const !== undefined && !deepEqual(schema.const, data)) err('const', 'valor diferente de const');

  if (typeof data === 'number') {
    if (schema.minimum !== undefined && data < schema.minimum) err('minimum', `menor que ${schema.minimum}`);
    if (schema.maximum !== undefined && data > schema.maximum) err('maximum', `maior que ${schema.maximum}`);
    if (schema.exclusiveMinimum !== undefined && data <= schema.exclusiveMinimum) err('exclusiveMinimum', `deve ser > ${schema.exclusiveMinimum}`);
    if (schema.exclusiveMaximum !== undefined && data >= schema.exclusiveMaximum) err('exclusiveMaximum', `deve ser < ${schema.exclusiveMaximum}`);
    if (schema.multipleOf !== undefined && !isMultiple(data, schema.multipleOf)) err('multipleOf', `não é múltiplo de ${schema.multipleOf}`);
  }
  if (typeof data === 'string') {
    const len = codePoints(data);
    if (schema.minLength !== undefined && len < schema.minLength) err('minLength', 'texto curto demais');
    if (schema.maxLength !== undefined && len > schema.maxLength) err('maxLength', 'texto longo demais');
    if (schema.pattern !== undefined && !new RegExp(schema.pattern, 'u').test(data)) err('pattern', 'não casa com o padrão');
  }
  if (Array.isArray(data)) {
    if (schema.minItems !== undefined && data.length < schema.minItems) err('minItems', 'poucos itens');
    if (schema.maxItems !== undefined && data.length > schema.maxItems) err('maxItems', 'itens demais');
    if (schema.uniqueItems === true) {
      outer: for (let i = 0; i < data.length; i++) for (let j = i + 1; j < data.length; j++) {
        if (deepEqual(data[i], data[j])) { err('uniqueItems', 'itens repetidos'); break outer; }
      }
    }
    let start = 0;
    if (Array.isArray(schema.prefixItems)) {
      schema.prefixItems.forEach((s, i) => { if (i < data.length) errors.push(...sub(s, data[i], `${path}/${i}`)); });
      start = schema.prefixItems.length;
    }
    if (schema.items !== undefined) for (let i = start; i < data.length; i++) errors.push(...sub(schema.items, data[i], `${path}/${i}`));
    if (schema.contains !== undefined && !data.some((x, i) => sub(schema.contains, x, `${path}/${i}`).length === 0)) err('contains', 'nenhum item casa com contains');
  }
  if (isObject(data)) {
    const keys = Object.keys(data);
    if (schema.minProperties !== undefined && keys.length < schema.minProperties) err('minProperties', 'poucas propriedades');
    if (schema.maxProperties !== undefined && keys.length > schema.maxProperties) err('maxProperties', 'propriedades demais');
    if (Array.isArray(schema.required)) for (const r of schema.required) if (!Object.prototype.hasOwnProperty.call(data, r)) err('required', `falta a propriedade ${r}`);
    const props = isObject(schema.properties) ? schema.properties : {};
    const patterns = isObject(schema.patternProperties) ? Object.entries(schema.patternProperties).map(([p, s]) => [new RegExp(p, 'u'), s]) : [];
    for (const k of keys) {
      const p = `${path}/${escapePointer(k)}`;
      let known = false;
      if (Object.prototype.hasOwnProperty.call(props, k)) { known = true; errors.push(...sub(props[k], data[k], p)); }
      for (const [re, s] of patterns) if (re.test(k)) { known = true; errors.push(...sub(s, data[k], p)); }
      if (!known && schema.additionalProperties !== undefined) {
        if (schema.additionalProperties === false) errors.push({ path: p, keyword: 'additionalProperties', message: `propriedade não permitida: ${k}` });
        else errors.push(...sub(schema.additionalProperties, data[k], p));
      }
    }
    if (isObject(schema.dependentRequired)) {
      for (const [k, deps] of Object.entries(schema.dependentRequired)) {
        if (!Object.prototype.hasOwnProperty.call(data, k)) continue;
        for (const dep of deps) if (!Object.prototype.hasOwnProperty.call(data, dep)) err('dependentRequired', `${k} exige ${dep}`);
      }
    }
  }
  if (Array.isArray(schema.allOf)) for (const s of schema.allOf) errors.push(...sub(s, data, path));
  if (Array.isArray(schema.anyOf) && !schema.anyOf.some(s => sub(s, data, path).length === 0)) err('anyOf', 'nenhuma alternativa casou');
  if (Array.isArray(schema.oneOf)) {
    const ok = schema.oneOf.filter(s => sub(s, data, path).length === 0).length;
    if (ok !== 1) err('oneOf', `${ok} alternativas casaram, esperada exatamente 1`);
  }
  if (schema.not !== undefined && sub(schema.not, data, path).length === 0) err('not', 'valor não deveria casar');
  if (schema.if !== undefined) {
    const passes = sub(schema.if, data, path).length === 0;
    if (passes && schema.then !== undefined) errors.push(...sub(schema.then, data, path));
    if (!passes && schema.else !== undefined) errors.push(...sub(schema.else, data, path));
  }
}

export function validate(schema, data) {
  const errors = [];
  check(schema, data, '', { root: schema, depth: 0 }, errors);
  return { valid: errors.length === 0, errors };
}
