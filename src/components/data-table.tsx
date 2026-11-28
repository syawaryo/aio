"use client";

import type { ReactNode } from "react";
import { Table, Text } from "@mantine/core";

export function DataTable({ columns, rows }: {
  columns: { key: string; title: ReactNode; width?: number }[];
  rows: { key: string | number; cells: Record<string, ReactNode> }[];
}) {
  return <Table.ScrollContainer minWidth={560} type="native">
    <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
      <Table.Thead><Table.Tr>{columns.map(({ key, title, width }) => <Table.Th key={key} w={width}>{title}</Table.Th>)}</Table.Tr></Table.Thead>
      <Table.Tbody>{rows.length ? rows.map(row => <Table.Tr key={row.key}>{columns.map(({ key }) => <Table.Td key={key}><>{row.cells[key]}</></Table.Td>)}</Table.Tr>) : <Table.Tr><Table.Td colSpan={columns.length}><Text size="sm" c="dimmed" ta="center" py="lg">データがありません</Text></Table.Td></Table.Tr>}</Table.Tbody>
    </Table>
  </Table.ScrollContainer>;
}
