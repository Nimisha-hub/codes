import { useSimStore } from '@/store/simStore';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { TrendingUp } from 'lucide-react';

export function RiskTrendSection() {
  const riskResult = useSimStore((s) => s.riskResult);
  const activeProfile = useSimStore((s) => s.activeProfile);
  const uploadedReport = useSimStore((s) => s.uploadedReport);
  const hasAppliedReport = uploadedReport?.status === 'applied';
  const isCustomScenario = (activeProfile && activeProfile.category !== 'healthy') || hasAppliedReport;

  const currentScore = isCustomScenario
    ? Math.max(0, Math.min(100, Math.round(riskResult?.score ?? 19)))
    : 19;

  const yAxisMax = currentScore > 45 ? 100 : 50;
  const dayOffsets = [-2, 0, -2, 3, 0, 4, 5];

  // This preview has no daily measurements, so keep the chart explicitly illustrative.
  const chartData = dayOffsets.map((offset, index) => ({
    day: `Day ${index + 1}`,
    score: Math.max(0, Math.min(yAxisMax, currentScore + offset)),
  }));

  return (
    <section className="overview-card overview-trend-card" id="card-risk-trend" aria-labelledby="risk-trend-title">
      <div className="overview-trend-header">
        <div className="overview-trend-title-group">
          <h3 className="overview-trend-title" id="risk-trend-title">
            <TrendingUp aria-hidden="true" />
            7-Day Risk Trend
          </h3>
          <span className="overview-trend-subheader">Simulated Data</span>
        </div>
      </div>

      <div
        className="overview-trend-chart-container"
        role="img"
        aria-label="Illustrative seven-day risk estimate; daily historical measurements are not available"
      >
        <ResponsiveContainer width="100%" height={84}>
          <AreaChart data={chartData} margin={{ top: 4, right: 5, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="risk-trend-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--brand-accent)" stopOpacity={0.2} />
                <stop offset="100%" stopColor="var(--brand-accent)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--line-soft)" vertical={false} />

            <XAxis
              dataKey="day"
              stroke="var(--t4)"
              fontSize={10}
              tickLine={false}
              axisLine={{ stroke: 'var(--line)' }}
            />

            <YAxis
              domain={[0, yAxisMax]}
              ticks={yAxisMax === 50 ? [0, 25, 50] : [0, 50, 100]}
              tickFormatter={(value: number) => `${value}%`}
              width={36}
              stroke="var(--t4)"
              fontSize={10}
              tickLine={false}
              axisLine={{ stroke: 'var(--line)' }}
            />

            <Tooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const data = payload[0].payload;
                  return (
                    <div className="overview-chart-tooltip">
                      <p className="overview-chart-tooltip-score">
                        {data.score}% Risk
                      </p>
                      <p className="overview-chart-tooltip-time">
                        {data.day}
                      </p>
                    </div>
                  );
                }
                return null;
              }}
            />

            <Area
              type="monotone"
              dataKey="score"
              stroke="none"
              fill="url(#risk-trend-area)"
              isAnimationActive={false}
            />

            <Line
              type="monotone"
              dataKey="score"
              stroke="var(--brand-accent)"
              strokeWidth={2.25}
              dot={{ r: 3, fill: 'var(--surface)', stroke: 'var(--brand-accent)', strokeWidth: 2 }}
              activeDot={{ r: 5, fill: 'var(--surface)', stroke: 'var(--brand-accent)', strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
