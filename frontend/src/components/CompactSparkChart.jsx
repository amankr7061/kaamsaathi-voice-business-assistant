import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import { formatPaise } from '../utils/money.js';

export default function CompactSparkChart({ data = [] }) {
  if (!data.length) {
    return <p className="muted small">No recorded days yet.</p>;
  }

  const chartData = data.map((d) => ({
    label: d.label,
    salesRupees: Math.round((d.salesPaise || 0) / 100),
    salesPaise: d.salesPaise || 0,
  }));

  return (
    <div className="spark-chart" aria-label="7-day sales overview chart">
      <ResponsiveContainer width="100%" height={84}>
        <AreaChart data={chartData} margin={{ top: 6, right: 4, left: 4, bottom: 0 }}>
          <defs>
            <linearGradient id="ksSalesFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#38205F" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#38205F" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 10, fill: '#6F6878' }}
          />
          <Tooltip
            formatter={(val) => [formatPaise(Number(val) * 100), 'Sales']}
            contentStyle={{
              borderRadius: '10px',
              border: '1px solid #E8DFF5',
              fontSize: '12px',
            }}
          />
          <Area
            type="monotone"
            dataKey="salesRupees"
            stroke="#38205F"
            strokeWidth={2.2}
            fill="url(#ksSalesFill)"
            dot={{ r: 2.5, fill: '#38205F' }}
            activeDot={{ r: 4, fill: '#E58A3A' }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
