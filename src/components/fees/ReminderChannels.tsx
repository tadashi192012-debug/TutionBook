import clsx from 'clsx';
import { smsLink, whatsappLink } from '../../lib/reminders';

function WhatsAppLogo() {
  return (
    <svg viewBox="0 0 24 24" className="size-[22px] shrink-0" aria-hidden>
      <path
        fill="#25D366"
        d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z"
      />
    </svg>
  );
}

function MessagesLogo() {
  return (
    <svg viewBox="0 0 24 24" className="size-[22px] shrink-0" aria-hidden>
      <rect width="24" height="24" rx="6" fill="#1A73E8" />
      <path
        fill="#fff"
        d="M6 7.6C6 6.72 6.72 6 7.6 6h8.8c.88 0 1.6.72 1.6 1.6v5.8c0 .88-.72 1.6-1.6 1.6h-4.55L8.2 18v-3h-.6C6.72 15 6 14.28 6 13.4V7.6Z"
      />
    </svg>
  );
}

const boxBase =
  'flex min-w-0 items-center justify-center gap-2 rounded-2xl border px-2.5 py-3 text-[12.5px] font-semibold';

/** WhatsApp and Messages shortcuts that open with the reminder text. */
export function ReminderChannels({
  phone,
  message,
  disabled = false,
  className,
}: {
  phone: string;
  message: string;
  /** True when the student owes nothing — the boxes grey out and do nothing. */
  disabled?: boolean;
  className?: string;
}) {
  if (!phone.trim() && !disabled) return null;

  const channels = [
    {
      key: 'whatsapp',
      label: 'WhatsApp',
      href: whatsappLink(phone, message),
      icon: <WhatsAppLogo />,
      external: true,
    },
    {
      key: 'sms',
      label: 'Messages',
      href: smsLink(phone, message),
      icon: <MessagesLogo />,
      external: false,
    },
  ];

  return (
    <div className={className}>
      <p
        className={clsx(
          'mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em]',
          disabled ? 'text-muted' : 'text-brand',
        )}
      >
        <span className="h-px flex-1 bg-line" aria-hidden />
        Send message
        <span className="h-px flex-1 bg-line" aria-hidden />
      </p>
      <div className="grid grid-cols-2 gap-2">
        {channels.map((channel) =>
          disabled ? (
            <span
              key={channel.key}
              aria-disabled="true"
              className={clsx(
                boxBase,
                'cursor-not-allowed border-line bg-neutral-50 text-muted opacity-45 grayscale',
              )}
            >
              {channel.icon}
              <span>{channel.label}</span>
            </span>
          ) : (
            <a
              key={channel.key}
              href={channel.href}
              target={channel.external ? '_blank' : undefined}
              rel={channel.external ? 'noreferrer noopener' : undefined}
              className={clsx(
                boxBase,
                'border-line bg-surface text-ink shadow-[0_1px_2px_rgba(9,61,45,0.06)] transition-all duration-200 hover:-translate-y-px hover:border-brand/45 hover:bg-brand-soft/50 hover:text-brand hover:shadow-[0_8px_18px_-12px_rgba(16,191,160,0.8)]',
              )}
            >
              {channel.icon}
              <span>{channel.label}</span>
            </a>
          ),
        )}
      </div>
    </div>
  );
}
