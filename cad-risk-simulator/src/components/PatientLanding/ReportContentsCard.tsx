import { ClipboardList } from 'lucide-react';
import { useReportView } from '@/features/reportView';

/**
 * What was read from the uploaded report(s): how many values, which history items the
 * report states, and findings it has that the app shows as text only. Replaces the
 * simulated risk trend and the rule-based disease bars, which were not from the report.
 */
export function ReportContentsCard() {
  const { reportCount, details, history, notUsed, modelInputs } = useReportView();
  const values = details.filter((d) => d.fieldKey !== 'patientId' && d.fieldKey !== 'patientName');
  const stated = history.filter((h) => h.value !== undefined);
  // history the model counted as "no" because the report doesn't say (diabetes is answered
  // by HbA1c / fasting glucose when the report has them)
  const notStated = modelInputs.filter((m) => m.source === 'assumed-no').map((m) => m.label.toLowerCase());

  return (
    <section className="overview-card report-contents-card" aria-labelledby="report-contents-title">
      <header className="dashboard-clinical-header">
        <h3 id="report-contents-title">
          <ClipboardList aria-hidden="true" />
          Read from your report
        </h3>
        <span>{reportCount > 1 ? `${reportCount} reports` : '1 report'}</span>
      </header>
      <dl className="report-contents-list">
        <div>
          <dt>Values read</dt>
          <dd>{values.length}</dd>
        </div>
        <div>
          <dt>History stated</dt>
          <dd>{stated.length > 0 ? stated.map((h) => `${h.label.replace(' (history)', '')}: ${h.value}`).join(' · ') : 'None'}</dd>
        </div>
        {notStated.length > 0 && (
          <div>
            <dt>Not in your report</dt>
            <dd>{notStated.join(', ')}: counted as no by the risk model.</dd>
          </div>
        )}
        {notUsed.length > 0 && (
          <div>
            <dt>Found, not used</dt>
            <dd>{notUsed.join(', ')}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}
