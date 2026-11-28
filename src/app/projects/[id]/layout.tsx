import { notFound } from "next/navigation";
import { getProject } from "@/lib/models";
import { ProjectShell } from "@/components/app-shell";

export const dynamic = "force-dynamic";
export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = getProject(Number(id));
  if (!p) notFound();
  return <ProjectShell id={p.id} name={p.name} domain={p.own_domains[0]} demo={!!p.is_demo}>{children}</ProjectShell>;
}
