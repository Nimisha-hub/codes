/**
 * Arohan CAD Risk Simulator
 * =========================
 * The app is the patient overview (landing) and the dashboard it opens
 * (components/PatientLanding/PatientLandingPage → DashboardPreview).
 *
 * usePipeline runs the simulated sensors, fusion and risk scoring for the whole
 * app, so the live waveforms, risk engine and scores stay current on every page.
 */

import { usePipeline } from './hooks/usePipeline';
import { PatientLandingPage } from './components/PatientLanding/PatientLandingPage';

export default function App() {
  usePipeline();
  return <PatientLandingPage />;
}
