import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icon";
import { requireUser } from "@/lib/auth";
import { get } from "@/lib/db";
import type { App } from "@/lib/types";

export default async function AppFrame({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const app = await get<App>("SELECT * FROM apps WHERE id = ?", Number((await params).id) || 0);
  if (!app) notFound();
  return (
    <div className="frame-page">
      <header className="row between">
        <div className="row"><Link href="/apps" className="icon-button" aria-label="Back to apps"><Icon name="left" /></Link><h1>{app.name}</h1></div>
        <a href={app.url} target="_blank" rel="noreferrer" className="button">Open in new tab</a>
      </header>
      <iframe src={app.url} title={app.name} allow="fullscreen" />
    </div>
  );
}
