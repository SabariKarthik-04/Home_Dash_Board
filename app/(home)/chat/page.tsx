import type { Metadata } from "next";
import { Chat } from "@/components/chat";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Chat" };
export default async function ChatPage() {
  const me = await requireUser();
  return <div className="chat-page"><h1>Chat</h1><Chat me={me.id} admin={me.role === "admin"} /></div>;
}
