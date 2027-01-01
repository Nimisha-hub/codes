/**
 * Very high blood pressure and low blood sugar in the detailed report.
 * Run from cad-risk-simulator/: npx tsx scripts/test_urgent_values.mts
 */
import { clinicalFindings, recommendedActions } from '../src/features/reportFindings.ts';

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean) => {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}`);
};
const first = (f: object) => recommendedActions(f as never, 'Low', 'model', []).doctor;
const status = (f: object) => clinicalFindings(f as never, undefined)[0].statusText;

check('195/125 is "Very high"', status({ systolic: 195, diastolic: 125 }) === 'Very high');
check('195/125: urgent advice comes first', /contact a doctor today/.test(first({ systolic: 195, diastolic: 125 })[0]));
check('195/125: no "routine visit"', !first({ systolic: 195, diastolic: 125 }).some((d) => /routine visit/i.test(d)));
check('195/125: no "have it rechecked"', !first({ systolic: 195, diastolic: 125 }).some((d) => /rechecked/.test(d)));
check('150/122 counts as very high', status({ systolic: 150, diastolic: 122 }) === 'Very high');
check('179/119 stays "High", recheck advice', status({ systolic: 179, diastolic: 119 }) === 'High' && first({ systolic: 179, diastolic: 119 }).some((d) => /rechecked/.test(d)));
check('fasting glucose 45 is "Very low", advice first', status({ fastingGlucose: 45 }) === 'Very low' && /very low/.test(first({ fastingGlucose: 45 })[0]));
check('fasting glucose 62 is "Low"', status({ fastingGlucose: 62 }) === 'Low' && /is low/.test(first({ fastingGlucose: 62 })[0]));
check('fasting glucose 70 and 99 are "Normal"', status({ fastingGlucose: 70 }) === 'Normal' && status({ fastingGlucose: 99 }) === 'Normal');
check('glucose after food 50 is "Very low"', status({ postprandialGlucose: 50 }) === 'Very low');
check('normal values: no urgent advice', !first({ systolic: 118, diastolic: 76, fastingGlucose: 90 }).some((d) => /today|at once/.test(d)));

console.log(`\nTOTAL PASSED: ${passed}\nTOTAL FAILED: ${failed}`);
process.exit(failed ? 1 : 0);
