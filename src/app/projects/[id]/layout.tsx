import { notFound } from "next/navigation";
import { getProject } from "@/lib/models";
import { DemoBanner } from "@/components/ui";
import { ProjectNav } from "./nav";

export const dynamic = "force-dynamic";

export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = getProject(Number(id));
  if (!p) notFound();
  return (
    <div className="flex flex-col gap-6 lg:flex-row">
      <aside className="min-w-0 lg:w-56 lg:shrink-0">
        <div className="mb-3 px-2">
          <div className="font-bold leading-tight">{p.name}</div>
          <div className="faint text-xs">{p.own_domains[0]}</div>
        </div>
        <ProjectNav id={p.id} />
      </aside>
      <main className="min-w-0 flex-1">
        {p.is_demo && <DemoBanner />}
        {children}
      </main>
    </div>
  );
}
