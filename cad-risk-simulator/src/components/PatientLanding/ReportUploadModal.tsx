// Report validation and extraction fixes: Nimisha (Dec 2026)
import { useState, useRef, useMemo, useCallback, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { useSimStore } from '@/store/simStore';
import type { UploadedReport } from '@/store/simStore';
import { parseReportFile } from '@/services/reportParser';
import {
  mergeExtractedReports,
  type ProcessedReportInput,
} from '@/services/multiReportMerger';
import { BpReadingsCard } from '@/components/ReportUpload/BpReadingsCard';
import { averageBp, emptyRows, readingsFromText, rowProblem, toRow, validReadings, type BpRow } from '@/features/bpReadings';
import {
  UploadCloud,
  FileText,
  AlertTriangle,
  X,
  RefreshCw,
  Plus,
} from 'lucide-react';

interface ReportUploadModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReportApplied: () => void;
}

interface QueuedFileItem {
  id: string;
  file: File;
  name: string;
  size: number;
  format: 'pdf' | 'image' | 'text';
  status: 'pending' | 'processing' | 'success' | 'error';
  progress: number;
  statusText?: string;
  errorMessage?: string;
  reportDate?: string;
  facilityName?: string;
  result?: any;
}

/**
 * Indian reports print day first: "05/08/2025" is 5 August. The browser reads it as May 8, so it is
 * written out with the month's name. Dates in any other form are returned as printed.
 */
function dayFirstDate(printed: string): string {
  const m = printed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  if (!m) return printed;
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1];
  return month ? `${Number(m[1])} ${month} ${m[3].length === 2 ? `20${m[3]}` : m[3]}` : printed;
}

export function ReportUploadModal({ open, onOpenChange, onReportApplied }: ReportUploadModalProps) {
  const [items, setItems] = useState<QueuedFileItem[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [duplicateNotice, setDuplicateNotice] = useState<string | null>(null);
  const [conflictResolutions, setConflictResolutions] = useState<Record<string, number>>({});
  const [isProcessingBatch, setIsProcessingBatch] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const bpFromReport = useRef(0); // rows filled from the report

  const setUploadedReport = useSimStore((s) => s.setUploadedReport);
  const setUploadedReports = useSimStore((s) => s.setUploadedReports);
  const setReportFields = useSimStore((s) => s.setReportFields);
  const setReportConflicts = useSimStore((s) => s.setReportConflicts);

  const isValidFormat = (file: File) => {
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name);
    const isText = file.type === 'text/plain' || file.name.toLowerCase().endsWith('.txt');
    return isPdf || isImage || isText;
  };

  const getFormatType = (file: File): 'pdf' | 'image' | 'text' => {
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) return 'pdf';
    if (file.type === 'text/plain' || file.name.toLowerCase().endsWith('.txt')) return 'text';
    return 'image';
  };

  // Add files to the queue with validation and duplicate prevention
  const addFiles = useCallback((incomingFiles: File[]) => {
    if (!incomingFiles || incomingFiles.length === 0) return;

    setDuplicateNotice(null);
    const newItems: QueuedFileItem[] = [];
    const duplicates: string[] = [];

    setItems((prevItems) => {
      const existingKeySet = new Set(prevItems.map((item) => `${item.name}-${item.size}`));

      for (const file of incomingFiles) {
        const key = `${file.name}-${file.size}`;
        if (existingKeySet.has(key)) {
          duplicates.push(file.name);
          continue;
        }
        existingKeySet.add(key);

        const format = getFormatType(file);

        if (file.size === 0) {
          newItems.push({
            id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            file,
            name: file.name,
            size: file.size,
            format,
            status: 'error',
            progress: 0,
            errorMessage: 'Selected file is empty (0 bytes).',
          });
        } else if (!isValidFormat(file)) {
          newItems.push({
            id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            file,
            name: file.name,
            size: file.size,
            format,
            status: 'error',
            progress: 0,
            errorMessage: 'Unsupported format. Supported formats are PDF, PNG, JPG, and TXT.',
          });
        } else {
          newItems.push({
            id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            file,
            name: file.name,
            size: file.size,
            format,
            status: 'pending',
            progress: 0,
            statusText: 'Ready to analyze',
          });
        }
      }

      if (duplicates.length > 0) {
        setDuplicateNotice(
          duplicates.length === 1
            ? `"${duplicates[0]}" is already in the upload queue.`
            : `${duplicates.length} files were already in the queue and skipped.`
        );
      }

      return [...prevItems, ...newItems];
    });
  }, []);

  // Handle Drag events
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isProcessingBatch) {
      setIsDragOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (isProcessingBatch) return;

    const droppedFiles = Array.from(e.dataTransfer.files || []);
    if (droppedFiles.length > 0) {
      addFiles(droppedFiles);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []);
    if (selectedFiles.length > 0) {
      addFiles(selectedFiles);
    }
    // Reset so same file can be re-selected if removed
    if (e.target) e.target.value = '';
  };

  // Remove an item from the queue
  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  // Process a single file item through the existing report parser pipeline
  const processItem = async (itemId: string, file: File) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? { ...item, status: 'processing', progress: 15, statusText: 'Running OCR & extracting...' }
          : item
      )
    );

    try {
      const extracted = await parseReportFile(file, (p, text) => {
        setItems((prev) =>
          prev.map((item) =>
            item.id === itemId
              ? { ...item, progress: p, statusText: text }
              : item
          )
        );
      });

      // A patient name or ID alone is not a clinical value: a file with nothing else (such as a
      // prescription) is reported as "nothing found", so it can't be applied as an empty report.
      const hasClinicalValue = Object.entries(extracted.fields).some(
        ([key, value]) => key !== 'patientName' && key !== 'patientId' && value !== undefined
      );
      if (hasClinicalValue) {
        setItems((prev) =>
          prev.map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  status: 'success',
                  progress: 100,
                  statusText: `Extracted ${extracted.extractedCount} clinical values`,
                  result: extracted,
                  reportDate: extracted.reportDate,
                  facilityName: extracted.facilityName,
                }
              : item
          )
        );
      } else {
        setItems((prev) =>
          prev.map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  status: 'error',
                  progress: 0,
                  errorMessage:
                    extracted.qualityWarning ??
                    'No supported clinical values found in this file. Upload a lab, vitals, or imaging report.',
                }
              : item
          )
        );
      }
    } catch (err: any) {
      console.error(`Report parse error for ${file.name}:`, err);
      const msg = err?.message || 'Could not extract parameters from this report.';
      setItems((prev) =>
        prev.map((item) =>
          item.id === itemId
            ? {
                ...item,
                status: 'error',
                progress: 0,
                errorMessage: msg,
              }
            : item
        )
      );
    }
  };

  // Retry processing a failed file
  const handleRetryItem = async (id: string) => {
    const targetItem = items.find((i) => i.id === id);
    if (!targetItem) return;
    await processItem(targetItem.id, targetItem.file);
  };

  // Process all pending files
  const handleProcessAllPending = async () => {
    const pendingItems = items.filter((item) => item.status === 'pending');
    if (pendingItems.length === 0) return;

    setIsProcessingBatch(true);
    try {
      // Process each document independently through the existing pipeline
      for (const item of pendingItems) {
        await processItem(item.id, item.file);
      }
    } finally {
      setIsProcessingBatch(false);
    }
  };

  // Compute merged results across all successfully extracted reports
  const successfulItems = useMemo(() => {
    return items.filter((item) => item.status === 'success' && item.result);
  }, [items]);

  const processedInputs: ProcessedReportInput[] = useMemo(() => {
    return successfulItems.map((item) => ({
      fileName: item.name,
      result: item.result,
      reportDate: item.reportDate,
      facilityName: item.facilityName,
    }));
  }, [successfulItems]);

  const mergedData = useMemo(() => {
    if (processedInputs.length === 0) return null;
    return mergeExtractedReports(processedInputs, conflictResolutions);
  }, [processedInputs, conflictResolutions]);

  // Blood pressure: up to three readings, filled from the report where it gives them.
  const reportBp = useMemo(() => {
    if (successfulItems.length === 1) {
      const several = readingsFromText(successfulItems[0].result.rawText ?? '');
      if (several.length > 0) return several;
    }
    const { systolic, diastolic } = mergedData?.mergedFields ?? {};
    return systolic !== undefined && diastolic !== undefined ? [{ systolic, diastolic }] : [];
  }, [successfulItems, mergedData]);
  const reportBpKey = reportBp.map((r) => `${r.systolic}/${r.diastolic}`).join(' ');
  const [bpRows, setBpRows] = useState<BpRow[]>(emptyRows);
  useEffect(() => {
    // the report's readings go first; readings typed by hand stay
    setBpRows((prev) => {
      const typed = prev.filter((r, i) => i >= bpFromReport.current && (r.systolic || r.diastolic));
      bpFromReport.current = reportBp.length;
      return [...reportBp.map(toRow), ...typed, ...emptyRows()].slice(0, 3);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportBpKey]);
  const bpReadings = validReadings(bpRows);
  const bpProblem = bpRows.some((r) => rowProblem(r));

  // Handle conflict choice selection
  const handleSelectConflictOption = (fieldKey: string, sourceIndex: number) => {
    setConflictResolutions((prev) => ({
      ...prev,
      [fieldKey]: sourceIndex,
    }));
  };

  // Applying is blocked while the reports look like two patients, or while a discrepancy has no
  // chosen value (unresolved values are left out, so the assessment would silently miss them).
  const applyBlockedReason = !mergedData
    ? null
    : mergedData.patientMismatch.length > 0
      ? 'Remove the other patient\'s report first.'
      : mergedData.hasUnresolvedConflicts
        ? 'Choose a value for each discrepancy above.'
        : bpProblem
          ? 'Correct the blood pressure readings above.'
          : null;

  // Apply merged results to the Arohan patient simulation state
  const handleApplyToPatient = () => {
    if (!mergedData || successfulItems.length === 0 || applyBlockedReason) return;

    // 1. Build individual UploadedReport entries for all processed documents
    const now = new Date();
    const timestamp =
      now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) +
      ' · ' +
      now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

    const individualReports: UploadedReport[] = successfulItems.map((item) => {
      const fileUrl = URL.createObjectURL(item.file);
      return {
        id: item.id,
        fileName: item.name,
        timestamp,
        fileUrl,
        fileType: item.format,
        reportDate: item.reportDate,
        facilityName: item.facilityName,
        extractedFields: item.result.fields,
        extractedCount: item.result.extractedCount,
        parameterDetails: item.result.parameterDetails,
        unmappedFields: item.result.unmappedFields,
        status: 'applied',
        patientName: item.result.patientName,
        patientId: item.result.patientId,
        summaryNote: item.result.summaryNote,
        analysisProgress: 100,
        analysisStatusText: `✓ ${item.result.extractedCount} values recognized`,
      };
    });

    // 2. Build the primary consolidated UploadedReport
    const primaryReportName =
      successfulItems.length === 1
        ? successfulItems[0].name
        : `${successfulItems.length} Reports Applied (${successfulItems.map((i) => i.name).join(', ')})`;

    // The blood pressure used is the average of the readings; the readings themselves are kept too.
    const bpAverage = averageBp(bpReadings);
    const appliedFields = bpAverage ? { ...mergedData.mergedFields, ...bpAverage } : mergedData.mergedFields;
    const bpChanged = bpAverage && bpReadings.map((r) => `${r.systolic}/${r.diastolic}`).join(' ') !== `${mergedData.mergedFields.systolic}/${mergedData.mergedFields.diastolic}`;
    const appliedDetails = bpChanged
      ? [
          ...mergedData.parameterDetails.filter((d) => d.fieldKey !== 'systolic' && d.fieldKey !== 'diastolic'),
          {
            parameter: bpReadings.length > 1 ? `Blood Pressure (average of ${bpReadings.length} readings)` : 'Blood Pressure (entered)',
            fieldKey: 'systolic' as const,
            value: `${bpAverage.systolic}/${bpAverage.diastolic}`,
            unit: 'mmHg',
            status: 'accepted' as const,
            rawSnippet: `Readings: ${bpReadings.map((r) => `${r.systolic}/${r.diastolic}`).join(', ')}`,
          },
        ]
      : mergedData.parameterDetails;

    const reportDates = [...new Set(successfulItems.filter((i) => i.reportDate).map((i) => dayFirstDate(i.reportDate!)))];
    const primaryReport: UploadedReport = {
      id: 'merged-report',
      fileName: primaryReportName,
      timestamp,
      fileUrl: URL.createObjectURL(successfulItems[0].file),
      fileType: successfulItems[0].format,
      status: 'applied',
      extractedFields: appliedFields,
      bpReadings: bpReadings.length > 1 ? bpReadings : undefined,
      extractedCount: mergedData.totalExtractedCount,
      parameterDetails: appliedDetails,
      unmappedFields: mergedData.unmappedFields,
      // several reports with different dates: all of them are listed
      reportDate: reportDates.length > 0 ? reportDates.join('; ') : undefined,
      patientName: mergedData.patientName,
      patientId: mergedData.patientId,
      summaryNote: mergedData.summaryNotes.join(' | '),
      analysisProgress: 100,
      analysisStatusText: `✓ Auto-read ${mergedData.totalExtractedCount} values from ${successfulItems.length} source report(s)`,
    };

    // 3. Synchronize with Zustand simulation store
    setReportFields(appliedFields);
    setUploadedReport(primaryReport);
    setUploadedReports(individualReports);
    setReportConflicts(mergedData.conflicts);

    onReportApplied();

    // 4. Close modal
    handleClose();
  };

  const handleReset = () => {
    setItems([]);
    setConflictResolutions({});
    bpFromReport.current = 0;
    setBpRows(emptyRows());
    setDuplicateNotice(null);
    setIsProcessingBatch(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    onOpenChange(false);
    setTimeout(() => {
      handleReset();
    }, 200);
  };

  const pendingCount = items.filter((i) => i.status === 'pending').length;
  const successCount = items.filter((i) => i.status === 'success').length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="report-modal-content">
        {/* Header */}
        <div className="report-modal-header">
          <div>
            <h3 className="report-modal-title">
              Upload Clinical Reports
            </h3>
            <p className="report-modal-desc">
              Add a lab, vitals, or imaging report to update your assessment.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="report-modal-close"
            aria-label="Close"
          >
            <X style={{ width: 16, height: 16 }} />
          </button>
        </div>

        {/* Hidden Multi-File Input */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.jpg,.jpeg,.png,.webp,.txt"
          onChange={handleFileInputChange}
          style={{ display: 'none' }}
        />

        {/* Main Content Area */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* State 1: No files selected yet */}
          {items.length === 0 && (
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`report-modal-dropzone ${isDragOver ? 'drag-over' : ''}`}
            >
              <div className="report-modal-icon-box">
                <UploadCloud style={{ width: 22, height: 22, strokeWidth: 1.9 }} />
              </div>

              <div>
                <p className="report-modal-drop-title">
                  Drop your clinical reports here
                </p>
                <p className="report-modal-drop-subtitle">
                  Select multiple files at once or <span className="report-modal-browse-link">browse from your device</span>
                </p>
              </div>

              <div className="report-modal-format-badge">
                <span>PDF</span>
                <span style={{ color: '#CBD5E1' }}>•</span>
                <span>JPG</span>
                <span style={{ color: '#CBD5E1' }}>•</span>
                <span>PNG</span>
                <span style={{ color: '#CBD5E1' }}>•</span>
                <span>TXT</span>
              </div>
            </div>
          )}

          {/* State 2: One or more files in queue */}
          {items.length > 0 && (
            <>
              {/* Duplicate notice if user attempted to upload same file */}
              {duplicateNotice && (
                <div
                  style={{
                    backgroundColor: '#FEF3C7',
                    border: '1px solid #FCD34D',
                    borderRadius: 8,
                    padding: '8px 12px',
                    fontSize: 12,
                    color: '#92400E',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <AlertTriangle style={{ width: 14, height: 14, flexShrink: 0 }} />
                    <span>{duplicateNotice}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDuplicateNotice(null)}
                    style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#92400E' }}
                  >
                    <X style={{ width: 13, height: 13 }} />
                  </button>
                </div>
              )}

              {/* Add more button row */}
              <div className="report-modal-add-row">
                <span className="report-modal-selected-count">
                  {items.length} {items.length === 1 ? 'Report' : 'Reports'} Selected
                  {successCount > 0 ? ` (${successCount} analyzed)` : ''}
                </span>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="report-modal-btn-add"
                  disabled={isProcessingBatch}
                >
                  <Plus style={{ width: 13, height: 13 }} />
                  <span>Add Another Report</span>
                </button>
              </div>

              {/* Queue List */}
              <div
                className="report-queue-container"
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                {items.map((item) => (
                  <div
                    key={item.id}
                    className={`report-queue-item ${item.status === 'error' ? 'error' : item.status === 'success' ? 'success' : ''}`}
                  >
                    <div className="report-queue-item-info">
                      <div className="report-modal-file-icon" style={{ width: 34, height: 34 }}>
                        <FileText style={{ width: 17, height: 17 }} />
                      </div>

                      <div className="report-queue-item-meta">
                        <p className="report-queue-item-title" title={item.name}>
                          {item.name}
                        </p>
                        <p className="report-queue-item-sub">
                          {(item.size / 1024).toFixed(1)} KB · {item.format.toUpperCase()}
                          {item.facilityName ? ` · ${item.facilityName}` : ''}
                          {item.reportDate ? ` · ${item.reportDate}` : ''}
                        </p>

                        {/* Individual progress bar during extraction */}
                        {item.status === 'processing' && (
                          <div style={{ marginTop: 4 }}>
                            <Progress
                              value={item.progress}
                              max={100}
                              className="h-1.5 bg-slate-200"
                              indicatorClassName="bg-blue-600"
                            />
                            <span className="report-modal-progress-text">
                              {item.statusText || `${item.progress}% complete`}
                            </span>
                          </div>
                        )}

                        {/* Error message */}
                        {item.status === 'error' && (
                          <span className="report-modal-error-message">
                            ⚠ {item.errorMessage}
                          </span>
                        )}

                        {/* Success summary */}
                        {item.status === 'success' && item.result && (
                          <span className="report-modal-success-summary">
                            ✓ {item.result.extractedCount} values extracted
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Actions on file item */}
                    <div className="report-queue-item-actions">
                      {item.status === 'pending' && (
                        <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-600 border-slate-200">
                          Ready
                        </Badge>
                      )}

                      {item.status === 'processing' && (
                        <div style={{ animation: 'spin 1s linear infinite', color: '#2563EB', display: 'flex' }}>
                          <RefreshCw style={{ width: 14, height: 14 }} />
                        </div>
                      )}

                      {item.status === 'error' && (
                        <button
                          type="button"
                          onClick={() => handleRetryItem(item.id)}
                          className="report-modal-close"
                          title="Retry this file"
                          style={{ color: '#2563EB', backgroundColor: '#EFF6FF' }}
                        >
                          <RefreshCw style={{ width: 14, height: 14 }} />
                        </button>
                      )}

                      {!isProcessingBatch && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="report-modal-close"
                          title="Remove file"
                        >
                          <X style={{ width: 14, height: 14 }} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Reports from different patients: must not be merged */}
              {mergedData && mergedData.patientMismatch.length > 0 && (
                <div
                  role="alert"
                  style={{
                    border: '1px solid #fca5a5',
                    background: '#fef2f2',
                    color: '#991b1b',
                    borderRadius: 12,
                    padding: '12px 14px',
                    fontSize: 13,
                    lineHeight: 1.5,
                  }}
                >
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 600 }}>
                    <AlertTriangle style={{ width: 16, height: 16, flexShrink: 0 }} />
                    These reports seem to belong to different patients
                  </div>
                  <ul style={{ margin: '6px 0 6px 18px', padding: 0 }}>
                    {mergedData.patientMismatch.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                  Remove the reports that aren't this patient's before applying, so two people's results aren't combined.
                </div>
              )}

              {/* Conflict Resolution Section */}
              {mergedData && mergedData.conflicts.length > 0 && (
                <div className="report-conflict-box">
                  <div className="report-conflict-header">
                    <AlertTriangle style={{ width: 16, height: 16, flexShrink: 0 }} />
                    <span>
                      Discrepancies Detected Across Reports ({mergedData.conflicts.length})
                    </span>
                  </div>

                  <p style={{ fontSize: 11.5, color: '#92400E', margin: 0 }}>
                    Different reports contain differing values for the same biomarkers. Please review and select which measurement to apply to the active assessment:
                  </p>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {mergedData.conflicts.map((conflict) => {
                      const selectedIdx = conflictResolutions[conflict.fieldKey];

                      return (
                        <div key={conflict.fieldKey} className="report-conflict-item">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span className="report-conflict-item-title">
                              {conflict.parameter}
                            </span>
                            {selectedIdx === undefined && (
                              <span style={{ fontSize: 10, color: '#DC2626', fontWeight: 600 }}>
                                Selection required
                              </span>
                            )}
                          </div>

                          <div className="report-conflict-options">
                            {conflict.sources.map((src, idx) => {
                              const isSelected = selectedIdx === idx;
                              return (
                                <div
                                  key={`${src.sourceFile}-${idx}`}
                                  className={`report-conflict-option ${isSelected ? 'selected' : ''}`}
                                  onClick={() => handleSelectConflictOption(conflict.fieldKey, idx)}
                                >
                                  <div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                      <input
                                        type="radio"
                                        name={`conflict-${conflict.fieldKey}`}
                                        checked={isSelected}
                                        onChange={() => handleSelectConflictOption(conflict.fieldKey, idx)}
                                        style={{ cursor: 'pointer' }}
                                      />
                                      <span style={{ fontWeight: 600 }}>
                                        {src.sourceFacility || src.sourceFile}
                                      </span>
                                    </div>
                                    <span style={{ fontSize: 10.5, color: '#64748B', marginLeft: 18 }}>
                                      {src.sourceDate ? `Date: ${src.sourceDate}` : 'No date specified'}
                                      {src.sourcePage ? ` · Page ${src.sourcePage}` : ''}
                                      {src.sourceFacility && src.sourceFacility !== src.sourceFile ? ` (${src.sourceFile})` : ''}
                                    </span>
                                  </div>

                                  <div style={{ textAlign: 'right', fontWeight: 700, fontSize: 12 }}>
                                    {String(src.value)} {src.unit || ''}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {mergedData && mergedData.patientMismatch.length === 0 && (
                <BpReadingsCard rows={bpRows} onChange={setBpRows} fromReport={reportBp.length} />
              )}

              {/* Combined Extracted Parameters Summary */}
              {mergedData && mergedData.totalExtractedCount > 0 && (
                <div className="report-modal-merged-parameters">
                  <div className="report-modal-merged-header">
                    <span className="report-modal-merged-title">
                      Combined Clinical Parameters ({mergedData.totalExtractedCount})
                    </span>
                    {mergedData.patientName && (
                      <span className="report-modal-patient-name">
                        Patient: <strong>{mergedData.patientName}</strong>
                      </span>
                    )}
                  </div>

                  <div className="report-modal-parameter-list">
                    {mergedData.parameterDetails.map((pd) => (
                      <Badge
                        key={`${pd.fieldKey}-${pd.sourceFile}`}
                        variant="outline"
                        className="report-modal-parameter-badge"
                      >
                        ✓ {pd.parameter}: {String(pd.value)} {pd.unit || ''}
                        {pd.sourceFile ? ` (${pd.sourceFile})` : ''}
                      </Badge>
                    ))}
                  </div>

                  {mergedData.unmappedFields.length > 0 && (
                    <span className="report-modal-unmapped-note">
                      Unmapped tests identified: {mergedData.unmappedFields.join(', ')}
                    </span>
                  )}

                  {successfulItems.filter((item) => item.result?.qualityWarning).map((item) => (
                    <p key={`quality-${item.id}`} className="report-modal-quality-warning" role="status">
                      ⚠ {successfulItems.length > 1 ? `${item.name}: ` : ''}{item.result!.qualityWarning}
                    </p>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="report-modal-footer">
          <div className="report-modal-privacy">
            <span style={{ fontSize: 12 }}>🔒</span>
            <span>Private · Local client OCR & processing</span>
          </div>

          <div className="report-modal-actions">
            <button
              type="button"
              onClick={handleClose}
              className="report-modal-btn-cancel"
            >
              {successCount > 0 ? 'Cancel' : 'Close'}
            </button>

            {/* "Upload & Analyze" button when pending files exist */}
            {pendingCount > 0 && (
              <button
                type="button"
                onClick={handleProcessAllPending}
                disabled={isProcessingBatch}
                className="report-modal-btn-primary"
              >
                {isProcessingBatch
                  ? 'Analyzing...'
                  : pendingCount === 1
                    ? 'Upload & Analyze'
                    : `Upload & Analyze All (${pendingCount})`}
              </button>
            )}

            {/* "Apply to Patient Assessment" when at least one report succeeded */}
            {successCount > 0 && pendingCount === 0 && (
              <>
                {applyBlockedReason && (
                  <span style={{ fontSize: 12, color: '#991b1b', alignSelf: 'center', maxWidth: 260 }}>{applyBlockedReason}</span>
                )}
                <button
                  type="button"
                  onClick={handleApplyToPatient}
                  className="report-modal-btn-done"
                  disabled={Boolean(applyBlockedReason)}
                  style={applyBlockedReason ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
                >
                  Apply to Patient Assessment ({successCount})
                </button>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
