'use client';
import { useState, useCallback } from 'react';
import { ConversationSidebar } from './ConversationSidebar';
import { ChatArea } from './ChatArea';
import Link from 'next/link';

export function ChatLayout() {
  const [activeConvId, setActiveConvId] = useState<string | undefined>();
  const [refreshKey, setRefreshKey] = useState(0);

  const handleNewConversation = useCallback(() => {
    setActiveConvId(undefined);
  }, []);

  const handleConversationCreated = useCallback((id: string) => {
    setActiveConvId(id);
    setRefreshKey((k) => k + 1);
  }, []);

  return (
    <div className="flex h-screen bg-neutral-50 overflow-hidden">
      {/* Sidebar */}
      <div className="w-60 shrink-0 bg-white border-r border-neutral-200 flex flex-col">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-neutral-100">
          <div className="w-2 h-2 rounded-full bg-blue-600" />
          <span className="font-medium text-sm">Inferlog</span>
          <Link href="/dashboard" className="ml-auto text-xs text-neutral-400 hover:text-neutral-700 transition-colors">
            Dashboard →
          </Link>
        </div>
        <ConversationSidebar
          key={refreshKey}
          activeId={activeConvId}
          onSelect={setActiveConvId}
          onNew={handleNewConversation}
        />
      </div>

      {/* Main chat area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <ChatArea
          conversationId={activeConvId}
          onConversationCreated={handleConversationCreated}
        />
      </div>
    </div>
  );
}
