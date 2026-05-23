'use client';
import ReactMarkdown from 'react-markdown';
import clsx from 'clsx';

interface Props {
  message: {
    role: 'user' | 'assistant';
    content: string;
    streaming?: boolean;
  };
}

export function ChatMessage({ message }: Props) {
  const isUser = message.role === 'user';

  return (
    <div className={clsx('flex', isUser ? 'justify-end' : 'justify-start')}>
      <div
        className={clsx(
          'max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed',
          isUser
            ? 'bg-blue-600 text-white rounded-br-md'
            : 'bg-white border border-neutral-200 text-neutral-800 rounded-bl-md'
        )}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap">{message.content}</p>
        ) : (
          <div className="text-sm leading-relaxed [&>p]:mb-2 [&>ul]:list-disc [&>ul]:pl-4 [&>ol]:list-decimal [&>ol]:pl-4 [&>code]:bg-neutral-100 [&>code]:px-1 [&>code]:rounded [&>pre]:bg-neutral-100 [&>pre]:p-3 [&>pre]:rounded-lg [&>pre]:overflow-x-auto [&>h1]:font-semibold [&>h2]:font-semibold [&>h3]:font-semibold">
            <ReactMarkdown>{message.content}</ReactMarkdown>
            {message.streaming && message.content === '' && (
              <div className="flex gap-1 py-1">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="w-1.5 h-1.5 rounded-full bg-neutral-400 animate-bounce"
                    style={{ animationDelay: `${i * 0.15}s` }}
                  />
                ))}
              </div>
            )}
            {message.streaming && message.content !== '' && (
              <span className="stream-cursor" />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
