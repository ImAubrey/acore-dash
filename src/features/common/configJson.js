import JSON5 from 'json5';

// Metrics accepts JSON values, so reject JSON5 numbers that JSON.stringify
// would silently change to null before sending a configuration to the core.
export function parseConfigJson(text) {
  return JSON5.parse(String(text ?? ''), (key, value) => {
    if (typeof value === 'number' && !Number.isFinite(value)) {
      throw new SyntaxError(`Non-finite number${key ? ` at ${key}` : ''} cannot be saved to the core.`);
    }
    return value;
  });
}

export async function formatConfigJson(text) {
  parseConfigJson(text);
  const [{ format }, { default: babel }, { default: estree }] = await Promise.all([
    import('prettier/standalone'),
    import('prettier/plugins/babel'),
    import('prettier/plugins/estree')
  ]);
  return (await format(text, {
    parser: 'json5', plugins: [babel, estree], tabWidth: 2,
    singleQuote: false, quoteProps: 'preserve'
  })).trimEnd();
}

export const CONFIG_JSON5_HINT = 'JSON5 supports // and /* */ comments, trailing commas, single quotes and unquoted keys. The core saves configuration values; comments are not retained after reloading or editing visual fields.';
