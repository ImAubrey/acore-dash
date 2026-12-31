const JA4_DB_REF_PREFIX = 'acore.internal.ja4db:';
const normalizeJa4Text = (value) => {
  const text = String(value || '').trim();
  if (!text || text === '-') return '';
  return text;
};
const normalizeUniqueJa4Label = (value) => {
  const text = normalizeJa4Text(value);
  if (!text) return '';
  return text.toLowerCase();
};
const pickJa4Text = (obj, keys) => {
  if (!obj || typeof obj !== 'object') return '';
  for (const key of keys) {
    const text = normalizeJa4Text(obj?.[key]);
    if (text) return text;
  }
  return '';
};
const parseJa4DbRef = (value) => {
  const text = normalizeJa4Text(value);
  if (!text) return null;
  const prefix = JA4_DB_REF_PREFIX;
  if (!text.toLowerCase().startsWith(prefix)) return null;
  const body = text.slice(prefix.length).trim();
  if (!body) return { dbRef: text };
  const sep = body.indexOf(':');
  if (sep <= 0 || sep >= body.length - 1) {
    return { dbRef: text };
  }
  const dbFile = normalizeJa4Text(body.slice(0, sep));
  const dbTag = normalizeJa4Text(body.slice(sep + 1));
  const out = { dbRef: text };
  if (dbFile) out.dbFile = dbFile;
  if (dbTag) {
    out.dbTag = dbTag;
    out.dbLabel = dbTag;
  }
  return out;
};

/** What the JA4 database says about the client of a flow, whatever an API version calls it. */
export const getDetailJa4Info = (detail) => {
  const root = detail && typeof detail === 'object' ? detail : {};
  const metadata = root?.metadata && typeof root.metadata === 'object' ? root.metadata : {};
  const objectCandidates = [
    metadata?.ja4,
    metadata?.ja4Info,
    metadata?.ja4info,
    root?.ja4,
    root?.ja4Info,
    root?.ja4info
  ].filter((item) => item && typeof item === 'object');
  const pickFromObjects = (keys) => {
    for (const candidate of objectCandidates) {
      const value = pickJa4Text(candidate, keys);
      if (value) return value;
    }
    return '';
  };

  const fingerprint = pickJa4Text(metadata, [
    'ja4',
    'ja4Fingerprint',
    'ja4_fingerprint',
    'ja4Fp',
    'ja4_fp'
  ]) || pickJa4Text(root, [
    'ja4',
    'ja4Fingerprint',
    'ja4_fingerprint',
    'ja4Fp',
    'ja4_fp'
  ]) || pickFromObjects([
    'fingerprint',
    'ja4',
    'value',
    'raw'
  ]);

  const dbLabel = pickJa4Text(metadata, [
    'ja4DbLabel',
    'ja4DBLabel',
    'ja4DatabaseLabel',
    'ja4_database_label',
    'ja4_db_label',
    'ja4Label',
    'ja4DbTag',
    'ja4DBTag',
    'ja4DatabaseTag',
    'ja4_database_tag',
    'ja4_db_tag',
    'ja4Tag',
    'ja4dbLabel',
    'ja4dbTag'
  ]) || pickJa4Text(root, [
    'ja4DbLabel',
    'ja4DBLabel',
    'ja4DatabaseLabel',
    'ja4_database_label',
    'ja4_db_label',
    'ja4Label',
    'ja4DbTag',
    'ja4DBTag',
    'ja4DatabaseTag',
    'ja4_database_tag',
    'ja4_db_tag',
    'ja4Tag',
    'ja4dbLabel',
    'ja4dbTag'
  ]) || pickFromObjects([
    'dbLabel',
    'databaseLabel',
    'label',
    'dbTag',
    'databaseTag',
    'tag'
  ]);

  const dbTag = pickJa4Text(metadata, [
    'ja4DbTag',
    'ja4DBTag',
    'ja4DatabaseTag',
    'ja4_database_tag',
    'ja4_db_tag',
    'ja4Tag',
    'ja4dbTag'
  ]) || pickJa4Text(root, [
    'ja4DbTag',
    'ja4DBTag',
    'ja4DatabaseTag',
    'ja4_database_tag',
    'ja4_db_tag',
    'ja4Tag',
    'ja4dbTag'
  ]) || pickFromObjects([
    'dbTag',
    'databaseTag',
    'tag'
  ]);

  const dbFile = pickJa4Text(metadata, [
    'ja4DbFile',
    'ja4DBFile',
    'ja4DatabaseFile',
    'ja4_database_file',
    'ja4_db_file',
    'ja4dbFile'
  ]) || pickJa4Text(root, [
    'ja4DbFile',
    'ja4DBFile',
    'ja4DatabaseFile',
    'ja4_database_file',
    'ja4_db_file',
    'ja4dbFile'
  ]) || pickFromObjects([
    'dbFile',
    'databaseFile',
    'file'
  ]);

  const refCandidates = [
    pickJa4Text(metadata, ['ja4DbRef', 'ja4DBRef', 'ja4DatabaseRef', 'ja4_db_ref', 'ja4Ref']),
    pickJa4Text(root, ['ja4DbRef', 'ja4DBRef', 'ja4DatabaseRef', 'ja4_db_ref', 'ja4Ref']),
    pickFromObjects(['dbRef', 'databaseRef', 'ref']),
    normalizeJa4Text(root?.rulePayload),
    normalizeJa4Text(root?.rule)
  ].filter(Boolean);

  let parsedRef = null;
  for (const candidate of refCandidates) {
    parsedRef = parseJa4DbRef(candidate);
    if (parsedRef) break;
  }

  const finalDbTag = normalizeUniqueJa4Label(dbTag || parsedRef?.dbTag || '');
  const finalDbLabel = normalizeUniqueJa4Label(dbLabel || finalDbTag || parsedRef?.dbLabel || '');
  const finalDbFile = dbFile || parsedRef?.dbFile || '';
  const out = {};
  if (fingerprint) out.fingerprint = fingerprint;
  if (finalDbLabel) out.dbLabel = finalDbLabel;
  if (finalDbTag) out.dbTag = finalDbTag;
  if (finalDbFile) out.dbFile = finalDbFile;
  if (parsedRef?.dbRef) out.dbRef = parsedRef.dbRef;
  return Object.keys(out).length > 0 ? out : null;
};

export const getDetailJa4DbLabel = (detail, fallback = '-') => {
  const label = getDetailJa4Info(detail)?.dbLabel || '';
  return label || fallback;
};
