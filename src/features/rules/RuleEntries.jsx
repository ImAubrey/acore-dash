import { Fragment, useMemo } from 'react';
import { formatFamilyCount, placeDynamicRuleFamilies } from './dynamicRuleEntries';

/** Instances of a dynamic rule, and how many it may have. */
export function FamilyCount({ family }) {
  return (
    <span
      className={`meta-pill${family.degraded ? ' warning-pill' : ''}`}
      title={`${family.instances} active, at most ${family.maxInstances}`}
    >
      {formatFamilyCount(family)}
    </span>
  );
}

function FamilyMarkers({ families = [] }) {
  return families.map((family) => (
    <div key={family.ruleTag} className="dynamic-rule-marker" data-family={family.ruleTag}>
      <span className="meta-pill firewall-action-pill trigger">dynamic</span>
      <span className="mono" title={family.ruleTag}>{family.ruleTag}</span>
      <FamilyCount family={family} />
    </div>
  ));
}

/**
 * The rows of a rule list. Between them stand the dynamic rules of the same
 * `target`, where the core checks them; a search shows only what it found.
 */
export function RuleEntries({ search, rules, families, target, renderRow }) {
  const shownFamilies = search.searching ? null : families;
  const places = useMemo(() => placeDynamicRuleFamilies(shownFamilies, rules, target), [shownFamilies, rules, target]);
  return (
    <>
      <FamilyMarkers families={places.first} />
      {search.entries.map(({ item, index }) => (
        <Fragment key={`${index}:${item?.ruleTag || ''}`}>
          <FamilyMarkers families={places.before.get(index)} />
          {renderRow(item, index)}
          <FamilyMarkers families={places.after.get(index)} />
        </Fragment>
      ))}
      <FamilyMarkers families={places.last} />
    </>
  );
}
