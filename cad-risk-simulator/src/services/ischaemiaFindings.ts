/**
 * Signs of reduced blood flow to the heart (ischaemia) stated in a heart test report.
 *
 * Read: a positive stress test, ischaemic ST depression / ischaemia on an ECG, a reversible or
 * stress-induced perfusion defect, and a regional wall motion problem on an echo. They lead
 * the dashboard instead of the risk model's estimate (features/reportView). The list is to be
 * confirmed by a clinician.
 *
 * Not read, on purpose: negated or ruled-out findings, criteria and "if positive" advice, the
 * reason for the test (indication), false-positive or upsloping ST changes, T-wave changes
 * alone, fixed defects, global hypokinesia, and ischaemia of other organs.
 */
export type IschaemiaKey = 'ischaemiaStress' | 'ischaemiaEcg' | 'ischaemiaPerfusion' | 'ischaemiaEcho';

/** Test name for patients, in the order findings are named. */
export const ISCHAEMIA_LABEL: Record<IschaemiaKey, string> = {
  ischaemiaStress: 'stress test',
  ischaemiaEcg: 'ECG',
  ischaemiaPerfusion: 'heart perfusion scan',
  ischaemiaEcho: 'heart ultrasound (echo)',
};

const ISCH = 'isch(?:a?e|æ)mi(?:a|c)\\b';
const STRESS_TEST = '(?:TMT|treadmill|stress\\s+(?:test|echo\\w*|ECG|study)|exercise\\s+(?:test|ECG|tolerance\\s+test)|dobutamine\\s+stress\\w*)';

const POSITIVE_STRESS = [
  new RegExp(`\\b${STRESS_TEST}\\b[^.;]{0,60}?\\bpositive\\b`, 'i'),
  new RegExp(`\\bpositive\\s+(?:\\w+\\s+){0,3}?${STRESS_TEST}\\b`, 'i'),
  new RegExp(`\\bpositive\\s+for\\s+(?:\\w+\\s+){0,4}?${ISCH}`, 'i'),
  /\bpositive\s+for\s+(?:\w+\s+){0,2}?RMI\b/i, // reversible myocardial ischaemia
  new RegExp(`(?<!non[-\\s])\\b(?:inducible|provocable|stress[-\\s]induced|exercise[-\\s]induced|reversible)\\s+(?:\\w+\\s+){0,3}?${ISCH}`, 'i'),
];
/** within a stress test report: "Test is positive", "Impression: Positive" */
const POSITIVE_RESULT = /\b(?:test|result|study|impression|conclusion|response)\b[\s:.\-–]*(?:(?:is|was)\s+)?(?:\w+\s+){0,1}?positive\b/i;
const ST_DEPRESSION = /\bST(?:[-\s]+(?:segment|T))?[-\s]+depressions?\b/i;
const ISCHAEMIA_WORD = new RegExp(`\\b${ISCH}(?!\\s+(?:heart\\s+disease|stroke|cardiomyopathy|mitral|attack|colitis|bowel|limb))`, 'i');
const OTHER_ORGAN = /\b(?:brain|cerebral|white\s+matter|small\s+vessel|limb|leg|foot|mesenteric|bowel|gut|retina\w*|renal|kidney|lungs?|pulmonary|lobes?|V\/Q|TIA)\b/i;
const PERFUSION_DEFECT = [
  /(?<!non[-\s])\b(?:reversible|inducible|stress(?:[-\s]induced)?)\s+(?:\w+\s+){0,4}?(?:perfusion\s+)?defects?\b/i,
  /\b(?:perfusion\s+)?defects?\b[^.;]{0,50}?(?<!non[-\s])\breversib(?:le|ility)\b/i,
];
const HEART_CONTEXT = /\b(?:myocard\w*|cardiac|heart|coronary|LAD|LCX|RCA|SPECT|MIBI|thallium|left\s+ventric\w*|LV)\b/i;
const WALL_MOTION = /\b(?:regional\s+)?wall\s+motion\s+abnormalit(?:y|ies)\b|\bRWMAs?\b|\b(?:hypo|a|dys)kine(?:sia|sis|tic)\b/i;
const WALL = /\b(?:wall|septum|septal|apex|apical|anterior|inferior|lateral|posterior|LAD|LCX|RCA|territory|segments?)\b/i;

const NEGATION = /\b(?:no|not|nil|without|negative|absent|absence\s+of|never|rule[sd]?\s+out|ruling\s+out|r\/o|free\s+of|if|false|non-?\s?diagnostic|inconclusive|equivocal|indeterminate)\b/i;
/** the test is planned, or this is what it looks for */
const PLANNED = /\b(?:advis\w+|recommend\w*|suggested|to\s+(?:look|evaluate|assess|detect|check|see|screen|exclude|confirm)|(?:evaluation|assessment|screening)\s+(?:of|for)|suspected)\b/i;
const CANNOT_EXCLUDE = /\b(?:cannot|can\s?not|can't|could\s+not|not)\s+(?:be\s+)?(?:ruled?\s+out|excluded?)\b/i;
/** "RWMA: Nil", "ST depression - not seen", "TMT result: Positive / Negative" */
const NEGATED_AFTER = /^\s*(?:\w+\s+){0,3}?(?:[:=\-–/|]\s*)?(?:(?:is|are|was|were)\s+)?(?:no\b(?!\s+(?:chest|angina|symptom|arrhythm))|nil\b|none\b|absent\b|negative\b|not\s+(?:seen|noted|present|detected|significant|identified|evident|observed|found|recorded|demonstrated|elicited)\b|\(\s*[-–]\s*\)|ruled\s+out\b|unlikely\b|excluded\b)/i;
const NOT_A_FINDING = /\b(?:criteri(?:a|on)|defined\s+as|is\s+considered|definition|interpretation\s+guide|reference)\b|^\s*(?:clinical\s+)?(?:indications?|reason(?:\s+for\s+\w+)?|referred\s+for|request)\b/i;
const MEASURED = /\d(?:\.\d+)?\s*mm\b|\bV[1-6]\b|\baV[FLR]\b|\bII\b/;

/** Is this mention denied? `before` is its sentence up to it, `carried` the end of an unfinished line above. */
function negated(carried: string, before: string, hit: string, after: string): boolean {
  if (CANNOT_EXCLUDE.test(before) || new RegExp(`^\\s*${CANNOT_EXCLUDE.source}`, 'i').test(after)) return false;
  if (NEGATION.test(hit) || PLANNED.test(before) || PLANNED.test(hit)) return true;
  // "but" / "however" start a new statement; so does a comma when the finding is measured
  // ("No arrhythmia, 2 mm ST depression in V4-V6"), but not in a list ("No chest pain, ST depression")
  // (a serial or lab number's "No" is not a denial)
  let scope = `${carried} ${before}`.replace(/\bNo\s*[.:]*\s*(?=\d)/gi, '').split(/\b(?:but|however|although)\b/i).pop() ?? '';
  if (/kinetic$/i.test(hit) && scope.includes(',')) scope = scope.split(',').pop() ?? '';
  if (MEASURED.test(`${scope.split(',').pop()} ${after}`) && scope.includes(',')) scope = scope.split(',').pop() ?? '';
  return NEGATION.test(scope) || NEGATED_AFTER.test(after) || /^[^.;,\d]{0,20}\b0(?:\.0)?\s*mm\b/i.test(after);
}

export function findIschaemia(source: string): { key: IschaemiaKey; snippet: string }[] {
  // a package or sponsor name ("AHC MALE - TMT - PAN INDIA") is not proof that a test was done
  const text = source.split('\n').filter((l) => !/\bPAN\s+INDIA\b|\bSponsor\b/i.test(l)).join('\n').replace(/(?<![\w+])\+\s?ve\b/gi, 'positive').replace(/(?<!\w)[-–]\s?ve\b/gi, 'negative');
  const found = new Map<IschaemiaKey, string>();
  const stressReport = new RegExp(`\\b(?:${STRESS_TEST}|Bruce\\s+protocol)\\b`, 'i').test(
    // a stress test that is only advised doesn't make this a stress test report
    text.replace(new RegExp(`\\b(?:advis\\w+|recommend\\w*|suggest(?:ed)?|consider|plan\\w*|needs?|refer\\w*)\\s+(?:\\w+\\s+){0,3}?${STRESS_TEST}|\\b${STRESS_TEST}\\s+(?:is\\s+)?(?:advis|recommend|suggest)\\w*`, 'gi'), ''),
  );
  const ecgReport = /\b(?:ECG|EKG|electrocardio\w*)\b/i.test(text);
  let carried = '';

  for (const line of text.split('\n')) {
    const parts = line.split(/(?<=[.;])\s+/);
    parts.forEach((s, i) => {
      const above = i === 0 ? carried : '';
      if (NOT_A_FINDING.test(s)) return;
      const look = (key: IschaemiaKey, patterns: RegExp[], ok: (s: string) => boolean = () => true) => {
        if (found.has(key) || !ok(s)) return;
        for (const re of patterns) {
          const m = s.match(re);
          if (m && !negated(above, s.slice(0, m.index), m[0], s.slice(m.index! + m[0].length))) {
            found.set(key, m[0]);
            return;
          }
        }
      };
      const own = !OTHER_ORGAN.test(s);
      look('ischaemiaStress', stressReport ? [...POSITIVE_STRESS, POSITIVE_RESULT] : POSITIVE_STRESS, () => own);
      const st = (x: string) => !/\bup-?\s?sloping\b/i.test(x);
      look(stressReport ? 'ischaemiaStress' : 'ischaemiaEcg', [ST_DEPRESSION], st);
      if (stressReport || ecgReport) look(stressReport ? 'ischaemiaStress' : 'ischaemiaEcg', [ISCHAEMIA_WORD], () => own);
      look('ischaemiaPerfusion', PERFUSION_DEFECT, () => own && HEART_CONTEXT.test(text) && /\bperfusion\b|\bSPECT\b|\bMIBI\b|\bthallium\b/i.test(text));
      look('ischaemiaEcho', [WALL_MOTION], (x) => !/\b(?:global|diffuse|generali[sz]ed)\b/i.test(x) && !/=/.test(x) && (/wall\s+motion|RWMA/i.test(x) || WALL.test(x)));
    });
    // a line that ends mid-sentence carries its last words on ("No evidence of" / "reversible ischaemia")
    const last = parts[parts.length - 1].trim();
    carried = !last || /[.;:]$|:\s*(?:no|nil|none|negative|absent)$/i.test(last) ? '' : last.split(/\s+/).slice(-6).join(' ');
    if (!/\b(?:no|not|without|negative\s+for|rule\s+out|of|for|or|any|significant|regional|definite|obvious|reversible|inducible|evidence|ischa?emic)$/i.test(carried)) carried = '';
  }
  return (Object.keys(ISCHAEMIA_LABEL) as IschaemiaKey[]).filter((k) => found.has(k)).map((key) => ({ key, snippet: found.get(key)! }));
}

/** "stress test", "stress test and ECG" for the findings a report has; '' when none. */
export function ischaemiaTests(f: Partial<Record<IschaemiaKey, boolean>>): string {
  const names = (Object.keys(ISCHAEMIA_LABEL) as IschaemiaKey[]).filter((k) => f[k]).map((k) => ISCHAEMIA_LABEL[k]);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] ?? '';
}
