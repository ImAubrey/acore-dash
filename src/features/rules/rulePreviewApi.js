export async function queryRulePreview(url, options = {}, request = fetch) {
  const response = await request(url, { ...options, cache: 'no-store' });
  if ([404, 405, 501].includes(response.status)) {
    throw new Error('Rule preview requires an Acore core with /rules/preview support. Update the connected core and retry.');
  }
  if ([401, 403].includes(response.status)) {
    throw new Error('Access denied. Check the access key for the connected core.');
  }
  const isJSON = response.headers.get('content-type')?.includes('application/json');
  if (!isJSON) throw new Error('The connected endpoint did not return a rule preview. Check the API address and core version.');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || data.message || 'Rule preview failed.');
  if (!['domain', 'ip'].includes(data?.kind) || typeof data?.target !== 'string' || !Array.isArray(data?.databases) ||
    data.databases.some(db => !db || typeof db.file !== 'string' || !Array.isArray(db.categories) || !Array.isArray(db.references))) {
    throw new Error('The core returned an invalid rule preview.');
  }
  return data;
}

export function rulePreviewSummary(result) {
  const databases = result.databases;
  const failed = databases.filter(db => db.error).length;
  const matched = databases.filter(db => !db.error && db.categories.length > 0).length;
  if (!databases.length) return `No ${result.kind === 'ip' ? 'GeoIP' : 'GeoSite'} databases are referenced by the active routing rules.`;
  if (failed === databases.length) return 'No databases could be queried. See the errors below.';
  return `Matched ${matched} of ${databases.length} referenced database(s).${failed ? ` ${failed} could not be queried.` : ''}`;
}

export function findPreviewRuleIndex(reference, rules, baselineRules = rules) {
  const tag = String(reference.ruleTag || '').trim();
  const taggedRules = tag ? rules.map((rule, index) => ({ rule, index }))
    .filter(({ rule }) => String(rule.ruleTag || '').trim() === tag) : [];
  const baselineTagCount = tag ? baselineRules.filter(rule => String(rule.ruleTag || '').trim() === tag).length : 0;
  if (taggedRules.length === 1 && baselineTagCount <= 1) return taggedRules[0].index;

  const index = reference.ruleIndex - 1;
  const original = baselineRules[index];
  if (!original || String(original.ruleTag || '').trim() !== tag) return -1;
  const originalJSON = JSON.stringify(original);
  if (JSON.stringify(rules[index]) === originalJSON) return index;
  return rules.findIndex(rule => JSON.stringify(rule) === originalJSON);
}
