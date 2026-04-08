"use client";

import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type TrendDatum = {
  label: string;
  income: number;
  expense: number;
};

type CategoryDatum = {
  name: string;
  total: number;
  color: string;
};

type DashboardChartsProps = {
  trend: TrendDatum[];
  byCategory: CategoryDatum[];
};

const euroFormatter = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

export function DashboardCharts({ trend, byCategory }: DashboardChartsProps) {
  return (
    <>
      <div style={{ width: "100%", height: 280 }}>
        <ResponsiveContainer>
          <BarChart data={trend}>
            <XAxis dataKey="label" tickLine={false} axisLine={false} />
            <YAxis
              tickLine={false}
              axisLine={false}
              tickFormatter={(value) => `${value}€`}
            />
            <Tooltip
              formatter={(value) => euroFormatter.format(Number(value))}
              contentStyle={{ borderRadius: 12, borderColor: "#eadfce" }}
            />
            <Bar dataKey="income" fill="#2ca88f" radius={[6, 6, 0, 0]} />
            <Bar dataKey="expense" fill="#d95c76" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div style={{ width: "100%", height: 280 }}>
        <ResponsiveContainer>
          <PieChart>
            <Pie
              data={byCategory}
              dataKey="total"
              nameKey="name"
              outerRadius={105}
              innerRadius={60}
              paddingAngle={2}
            >
              {byCategory.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value) => euroFormatter.format(Number(value))}
              contentStyle={{ borderRadius: 12, borderColor: "#eadfce" }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}
