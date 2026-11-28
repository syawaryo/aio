"use client";

import type { ReactNode } from "react";
import { Table } from "antd";

/** Keep RSC slots inside an element: rc-table treats a bare lazy slot as a legacy render object. */
export function DataTable({ columns, rows }: {
  columns: { key: string; title: ReactNode; width?: number }[];
  rows: { key: string | number; cells: Record<string, ReactNode> }[];
}) {
  return <Table rowKey="key" pagination={false} scroll={{ x: "max-content" }}
    columns={columns.map(({ key, title, width }) => ({ key, title, width, render: (_: unknown, row: typeof rows[number]) => <>{row.cells[key]}</> }))}
    dataSource={rows} />;
}
