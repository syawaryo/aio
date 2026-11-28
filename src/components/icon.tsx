import type { CSSProperties } from "react";
import { DashboardIcon, ChatBubbleIcon, Link2Icon, BarChartIcon, ActivityLogIcon, FileTextIcon, CheckCircledIcon, Pencil2Icon, PlayIcon, MixerHorizontalIcon, ArrowRightIcon, PlusIcon, GlobeIcon, MagicWandIcon, MagnifyingGlassIcon, HamburgerMenuIcon, Cross2Icon, QuestionMarkCircledIcon } from "@radix-ui/react-icons";
const icons = { overview: DashboardIcon, questions: ChatBubbleIcon, sources: Link2Icon, compare: BarChartIcon, traffic: ActivityLogIcon, audit: FileTextIcon, actions: CheckCircledIcon, content: Pencil2Icon, runs: PlayIcon, settings: MixerHorizontalIcon, arrow: ArrowRightIcon, plus: PlusIcon, globe: GlobeIcon, spark: MagicWandIcon, search: MagnifyingGlassIcon, menu: HamburgerMenuIcon, close: Cross2Icon, help: QuestionMarkCircledIcon };
export type IconName = keyof typeof icons;
export function Icon({ name, className = "", style }: { name: IconName; className?: string; style?: CSSProperties }) {
  const Component = icons[name];
  return <Component width={16} height={16} aria-hidden="true" className={`shrink-0 ${className}`} style={style} />;
}
