// A strict validator for the OpenAPI-style subset Vertex accepts as `responseSchema`.
// The same schema object is sent to the model and enforced locally, so structured output is never trusted blindly.
// Unknown object keys are rejected; every array and string carries an explicit bound.

const TYPES = new Set(['OBJECT', 'ARRAY', 'STRING', 'INTEGER', 'NUMBER', 'BOOLEAN'])

/** Throws when a schema is malformed or unbounded, so prompts cannot ship an unsafe output contract. */
export function assertBoundedSchema(schema, where = '$') {
  if (!schema || typeof schema !== 'object' || !TYPES.has(schema.type)) throw new TypeError(`${where}: unknown schema type.`)
  if (schema.type === 'OBJECT') {
    if (!schema.properties || typeof schema.properties !== 'object') throw new TypeError(`${where}: objects declare properties.`)
    for (const key of schema.required ?? []) if (!Object.hasOwn(schema.properties, key)) throw new TypeError(`${where}: required ${key} is not a property.`)
    for (const [key, child] of Object.entries(schema.properties)) assertBoundedSchema(child, `${where}.${key}`)
  } else if (schema.type === 'ARRAY') {
    if (!Number.isSafeInteger(schema.maxItems) || schema.maxItems < 1 || schema.maxItems > 200) throw new TypeError(`${where}: arrays need maxItems ≤ 200.`)
    assertBoundedSchema(schema.items, `${where}[]`)
  } else if (schema.type === 'STRING' && !schema.enum) {
    if (!Number.isSafeInteger(schema.maxLength) || schema.maxLength < 1 || schema.maxLength > 20_000) throw new TypeError(`${where}: strings need maxLength.`)
  }
}

export function validateAgainstSchema(value, schema, where = '$', errors = []) {
  const fail = (message) => { if (errors.length < 40) errors.push(`${where}: ${message}`) }
  if (value === null && schema.nullable) return errors
  switch (schema.type) {
    case 'OBJECT': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) { fail('expected an object'); break }
      for (const key of Object.keys(value)) if (!Object.hasOwn(schema.properties, key)) fail(`unexpected property ${key}`)
      for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) fail(`missing ${key}`)
      for (const [key, child] of Object.entries(schema.properties)) if (Object.hasOwn(value, key)) validateAgainstSchema(value[key], child, `${where}.${key}`, errors)
      break
    }
    case 'ARRAY':
      if (!Array.isArray(value)) { fail('expected an array'); break }
      if (value.length > schema.maxItems) fail(`more than ${schema.maxItems} items`)
      if (schema.minItems && value.length < schema.minItems) fail(`fewer than ${schema.minItems} items`)
      value.slice(0, schema.maxItems).forEach((item, index) => validateAgainstSchema(item, schema.items, `${where}[${index}]`, errors))
      break
    case 'STRING':
      if (typeof value !== 'string') { fail('expected a string'); break }
      if (schema.enum && !schema.enum.includes(value)) fail(`not one of ${schema.enum.join(', ')}`)
      if (schema.maxLength && value.length > schema.maxLength) fail(`longer than ${schema.maxLength}`)
      if (schema.minLength && value.length < schema.minLength) fail(`shorter than ${schema.minLength}`)
      break
    case 'INTEGER':
      if (!Number.isSafeInteger(value)) { fail('expected an integer'); break }
      if (schema.minimum !== undefined && value < schema.minimum) fail(`below ${schema.minimum}`)
      if (schema.maximum !== undefined && value > schema.maximum) fail(`above ${schema.maximum}`)
      break
    case 'NUMBER':
      if (typeof value !== 'number' || !Number.isFinite(value)) { fail('expected a number'); break }
      if (schema.minimum !== undefined && value < schema.minimum) fail(`below ${schema.minimum}`)
      if (schema.maximum !== undefined && value > schema.maximum) fail(`above ${schema.maximum}`)
      break
    case 'BOOLEAN':
      if (typeof value !== 'boolean') fail('expected a boolean')
      break
    default:
      fail('unknown schema type')
  }
  return errors
}

/** Preserve the required shape while avoiding the provider's schema-complexity ceiling. Local validation owns bounds. */
export function toVertexSchema(schema) {
  const shape = { type: schema.type, ...(schema.nullable ? { nullable: true } : {}), ...(schema.enum ? { enum: schema.enum } : {}) }
  if (schema.type === 'OBJECT') return { ...shape, properties: Object.fromEntries(Object.entries(schema.properties).map(([key, child]) => [key, toVertexSchema(child)])),
    ...(schema.required ? { required: schema.required } : {}) }
  if (schema.type === 'ARRAY') return { ...shape, items: toVertexSchema(schema.items) }
  return shape
}
