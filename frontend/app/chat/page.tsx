import type { Metadata } from "next";

import { ChatLanding } from "@/components/chat/chat-landing";

export const metadata: Metadata = { title: "Chat" };

export default function ChatIndexPage() {
  return <ChatLanding />;
}
