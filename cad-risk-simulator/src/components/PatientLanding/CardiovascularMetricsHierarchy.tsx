import type { ReactNode } from 'react';
import { Heart, Stethoscope, Scale, Tag, Star, ScanHeart } from 'lucide-react';
import { useSimStore } from '@/store/simStore';
import { useReportView } from '@/features/reportView';

interface Reading {
  id: string;
  name: string;
  value?: string;
  unit: string;
  icon: ReactNode;
}

const STENOSIS_LABEL: Record<string, string> = {
  none: 'None',
  '<50%': 'Under 50%',
  '50-70%': '50–69%',
  '>70%': '70% or more',
};

/**
 * Readings from the uploaded report only. The dashboard used to show live simulator values
 * (heart rate, BP, HRV, SpO2) here; those are not the patient's, so a reading the report
 * doesn't give is listed as "not in your report" instead.
 */
export function CardiovascularMetricsHierarchy() {
  const { fields } = useReportView();
  const f = fields;
  const averaged = useSimStore((s) => (s.uploadedReport?.status === 'applied' ? s.uploadedReport.bpReadings : undefined));

  const readings: Reading[] = [
    {
      id: 'bp',
      name: 'Blood Pressure',
      value: f.systolic !== undefined && f.diastolic !== undefined ? `${Math.round(f.systolic)} / ${Math.round(f.diastolic)}` : f.systolic !== undefined ? `${Math.round(f.systolic)} systolic` : undefined,
      unit: 'mmHg',
      icon: <Stethoscope className="overview-metric-icon" style={{ color: '#3B82F6' }} />,
    },
    {
      id: 'hr',
      name: 'Heart Rate',
      value: f.heartRate !== undefined ? `${Math.round(f.heartRate)}` : undefined,
      unit: 'bpm',
      icon: <Heart className="overview-metric-icon" style={{ color: '#EF4444' }} />,
    },
    {
      id: 'bmi',
      name: 'Body Mass Index',
      value: f.bmi !== undefined ? f.bmi.toFixed(1) : undefined,
      unit: 'kg/m²',
      icon: <Scale className="overview-metric-icon" style={{ color: '#10B981' }} />,
    },
    {
      id: 'cac',
      name: 'Calcium Score (CAC)',
      value: f.cac !== undefined ? `${Math.round(f.cac)}` : undefined,
      unit: 'Agatston',
      icon: <Star className="overview-metric-icon" style={{ color: '#F59E0B' }} />,
    },
    {
      id: 'stenosis',
      name: 'Coronary Narrowing',
      value: f.stenosisSeverity ? STENOSIS_LABEL[f.stenosisSeverity] : undefined,
      unit: '',
      icon: <ScanHeart className="overview-metric-icon" style={{ color: '#06B6D4' }} />,
    },
    {
      id: 'fai',
      name: 'Fat Attenuation (FAI)',
      value: f.fai !== undefined ? f.fai.toFixed(1) : undefined,
      unit: 'HU',
      icon: <Tag className="overview-metric-icon" style={{ color: '#8B5CF6' }} />,
    },
  ];
  const shown = readings.filter((r) => r.value !== undefined);
  const missing = readings.filter((r) => r.value === undefined);

  return (
    <section className="overview-vitals-section" aria-labelledby="vitals-heading">
      <div className="overview-section-header-compact">
        <h3 className="overview-section-subtext" id="vitals-heading">From your report</h3>
      </div>
      {shown.length > 0 ? (
        <div className="overview-vitals-grid">
          {shown.map((v) => (
            <div key={v.id} className="overview-card overview-vital-card" id={`card-vital-${v.id}`}>
              <div className="overview-vital-card-header">
                <div className="overview-vital-title-group">
                  <div className="overview-vital-icon-box">{v.icon}</div>
                  <span className="overview-vital-name">{v.name}</span>
                </div>
              </div>
              <div className="overview-vital-value-row">
                <span className="overview-vital-value font-tabular">{v.value}</span>
                {v.unit && <span className="overview-vital-unit">{v.unit}</span>}
              </div>
              {v.id === 'bp' && averaged && (
                <p className="overview-vital-note" title={averaged.map((r) => `${r.systolic}/${r.diastolic}`).join(', ')}>
                  Average of {averaged.length} readings
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="overview-not-in-report">Your report has no blood pressure, heart rate, BMI or heart scan values.</p>
      )}
      {shown.length > 0 && missing.length > 0 && (
        <p className="overview-not-in-report">Not in your report: {missing.map((m) => m.name.replace(/ \(.*\)$/, '')).join(', ')}.</p>
      )}
    </section>
  );
}
