'use client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatDistanceToNow } from 'date-fns';
import type { Conversation } from '@inferlog/shared';

const PROVIDER_COLORS: Record<string, string> = {
  anthropic: 'bg-blue-50 text-blue-700',
  openai: 'bg-green-50 text-green-700',
  gemini: 'bg-amber-50 text-amber-700',
};

interface Props {
  activeId?: string;
  onSelect: (id: string) => void;
  onNew: () => void;
}

export function ConversationSidebar({ activeId, onSelect, onNew }: Props) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['conversations'],
    queryFn: () => api.getConversations(),
    refetchInterval: 15000,
  });

  const deleteMutation = useMutation({
    mutationFn: api.deleteConversation,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['conversations'] }),
  });

  const conversations: Conversation[] = data?.data ?? [];

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <div className="px-3 py-2">
        <button
          onClick={onNew}
          className="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg bg-neutral-50 hover:bg-neutral-100 border border-neutral-200 transition-colors text-left"
        >
          <span className="text-neutral-400">+</span>
          <span className="text-neutral-600">New conversation</span>
        </button>
      </div>

      <div className="px-3 pb-1">
        <p className="text-[10px] font-medium text-neutral-400 uppercase tracking-wider">Recent</p>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-4">
        {isLoading && (
          <div className="space-y-2 px-2 pt-1">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-12 bg-neutral-100 rounded-lg animate-pulse" />
            ))}
          </div>
        )}

        {conversations.map((conv) => (
          <div
            key={conv.id}
            className={`group relative flex flex-col px-3 py-2.5 rounded-lg cursor-pointer mb-0.5 transition-colors ${
              activeId === conv.id ? 'bg-neutral-100' : 'hover:bg-neutral-50'
            }`}
            onClick={() => onSelect(conv.id)}
          >
            <span className="text-sm font-medium text-neutral-800 truncate pr-5">{conv.title}</span>
            <div className="flex items-center gap-2 mt-0.5">
              <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${PROVIDER_COLORS[conv.provider] ?? 'bg-neutral-100 text-neutral-600'}`}>
                {conv.provider}
              </span>
              <span className="text-[11px] text-neutral-400">
                {formatDistanceToNow(new Date(conv.updatedAt), { addSuffix: true })}
              </span>
            </div>

            <button
              onClick={(e) => { e.stopPropagation(); deleteMutation.mutate(conv.id); }}
              className="absolute right-2 top-2 opacity-0 group-hover:opacity-100 text-neutral-400 hover:text-red-500 transition-opacity text-xs px-1"
              aria-label="Delete conversation"
            >
              ×
            </button>
          </div>
        ))}

        {!isLoading && conversations.length === 0 && (
          <p className="text-xs text-neutral-400 text-center px-4 pt-8">No conversations yet. Start one above.</p>
        )}
      </div>
    </div>
  );
}
