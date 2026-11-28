import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatDayLabel } from '../utils/date.js';
import { formatPaise } from '../utils/money.js';

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <strong>{label}</strong>
      {payload.map((entry) => (
        <div key={entry.dataKey}>
          <span className={`dot dot-${entry.dataKey === 'salesPaise' ? 'sales' : 'expense'}`} />
          {entry.dataKey === 'salesPaise' ? 'Sale' : 'Kharcha'}: {formatPaise(entry.value)}
        </div>
      ))}
    </div>
  );
}

export default function TrendChart({ data }) {
  const rows = data.map((row) => ({ ...row, label: formatDayLabel(row.date) }));
  const hasData = rows.some((row) => row.salesPaise > 0 || row.expensesPaise > 0);

  if (!hasData) {
    return (
      <div className="chart-empty">
        <p className="muted">Abhi koi sale ya kharcha record nahi hua.</p>
        <p className="muted small">Pehli entry karne ke liye “Bol” dabao.</p>
      </div>
    );
  }

  return (
    <div className="chart-wrap" aria-label="Sales and expenses trend">
      <ResponsiveContainer width="100%" height={168}>
        <BarChart data={rows} barGap={3} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
          <CartesianGrid vertical={false} stroke="#EFE7DA" strokeDasharray="3 3" />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 11, fill: '#6F6878' }}
          />
          <YAxis hide />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(56,32,95,0.05)' }} />
          <Bar dataKey="salesPaise" fill="#38205F" radius={[5, 5, 0, 0]} maxBarSize={18} />
          <Bar dataKey="expensesPaise" fill="#E58A3A" radius={[5, 5, 0, 0]} maxBarSize={18} />
        </BarChart>
      </ResponsiveContainer>
      <div className="chart-legend">
        <span><i className="dot dot-sales" /> Sale</span>
        <span><i className="dot dot-expense" /> Kharcha</span>
      </div>
    </div>
  );
}
