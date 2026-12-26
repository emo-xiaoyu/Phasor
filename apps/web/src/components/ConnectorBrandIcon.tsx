export function ConnectorBrandIcon({ appId, size = 28 }: { appId: string; size?: number }) {
  const boxStyle = { width: size, height: size };
  const svgSize = Math.round(size * 0.62);

  const wrap = (bgClass: string, children: React.ReactNode) => (
    <span
      style={boxStyle}
      className={`inline-flex shrink-0 items-center justify-center rounded-xl shadow-2xs ring-1 ring-black/5 ${bgClass}`}
    >
      {children}
    </span>
  );

  switch (appId) {
    case 'github':
      return wrap(
        'bg-[#181717] text-white',
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.07.78 2.15 0 1.55-.01 2.8-.01 3.18 0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
        </svg>
      );
    case 'gitlab':
      return wrap(
        'bg-[#FFF5F0] text-[#FC6D26]',
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24" fill="currentColor">
          <path d="M22.65 14.39 12 22.13 1.35 14.39a.84.84 0 0 1-.3-.94l1.22-3.78 2.44-7.51a.42.42 0 0 1 .82 0l2.44 7.51h8.06l2.44-7.51a.42.42 0 0 1 .82 0l2.44 7.51 1.22 3.78a.84.84 0 0 1-.3.94Z" />
        </svg>
      );
    case 'vercel':
      return wrap(
        'bg-black text-white',
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 3 23 21H1L12 3Z" />
        </svg>
      );
    case 'cloudflare':
      return wrap(
        'bg-[#FFF7ED] text-[#F38020]',
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24" fill="currentColor">
          <path d="M17.6 11.2a5.5 5.5 0 0 0-10.7-1.4A4.2 4.2 0 0 0 3 14c0 2.3 1.9 4 4.2 4h10.2c2 0 3.6-1.5 3.6-3.4 0-1.8-1.4-3.3-3.4-3.4Z" />
        </svg>
      );
    case 'supabase':
      return wrap(
        'bg-[#ECFDF5] text-[#3ECF8E]',
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24" fill="currentColor">
          <path d="M13.5 2.5 4.2 13.8c-.5.6-.1 1.5.7 1.5h6.6v6.2c0 .9 1.1 1.3 1.7.6l9.3-11.3c.5-.6.1-1.5-.7-1.5h-6.6V3.1c0-.9-1.1-1.3-1.7-.6Z" />
        </svg>
      );
    case 'netlify':
      return wrap(
        'bg-[#ECFEFF] text-[#00AD9F]',
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 2 22 12 12 22 2 12 12 2Zm0 4.2L6.2 12 12 17.8 17.8 12 12 6.2Z" />
        </svg>
      );
    case 'context7':
      return wrap(
        'bg-[#065F46] text-white',
        <svg
          width={svgSize}
          height={svgSize}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 6h10a4 4 0 0 1 0 8H8" />
          <path d="M12 18h8l-4-8" />
        </svg>
      );
    case 'feishu':
      return wrap(
        'bg-[#EFF6FF] text-[#00D6B9]',
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24" fill="none">
          <path d="M4 6.5 11.5 4l8.5 7.5-7 8.5L4 14V6.5Z" fill="#3370FF" />
          <path d="M4 14l9 6 3-4.5-6-4L4 14Z" fill="#00D6B9" />
        </svg>
      );
    case 'slack':
      return wrap(
        'bg-white',
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24">
          <rect x="3" y="10" width="7" height="3" rx="1.5" fill="#E01E5A" />
          <rect x="10" y="3" width="3" height="7" rx="1.5" fill="#36C5F0" />
          <rect x="14" y="11" width="7" height="3" rx="1.5" fill="#2EB67D" />
          <rect x="11" y="14" width="3" height="7" rx="1.5" fill="#ECB22E" />
        </svg>
      );
    case 'telegram':
      return wrap(
        'bg-[#229ED9] text-white',
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24" fill="currentColor">
          <path d="M21.2 4.6 2.9 11.7c-.8.3-.8 1.4 0 1.7l4.6 1.5 1.8 5.4c.2.7 1.1.8 1.6.3l2.6-2.5 4.8 3.5c.6.4 1.5.1 1.7-.7L22.5 5.8c.2-.9-.5-1.6-1.3-1.2Z" />
        </svg>
      );
    case 'discord':
      return wrap(
        'bg-[#5865F2] text-white',
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24" fill="currentColor">
          <path d="M19.3 5.3A16 16 0 0 0 15.4 4l-.5 1a14 14 0 0 0-5.8 0l-.5-1a16 16 0 0 0-3.9 1.3C2.3 9 1.7 12.6 2 16.1a16.2 16.2 0 0 0 4.9 2.5l1-1.6a10 10 0 0 1-1.6-.8l.4-.3a11.3 11.3 0 0 0 10.6 0l.4.3c-.5.3-1 .6-1.6.8l1 1.6a16.2 16.2 0 0 0 4.9-2.5c.4-4-.6-7.6-2.7-10.8ZM9 14c-.8 0-1.5-.8-1.5-1.8S8.2 10.4 9 10.4s1.5.8 1.5 1.8S9.8 14 9 14Zm6 0c-.8 0-1.5-.8-1.5-1.8s.7-1.8 1.5-1.8 1.5.8 1.5 1.8S15.8 14 15 14Z" />
        </svg>
      );
    case 'sentry':
      return wrap(
        'bg-[#362D59] text-white',
        <svg
          width={svgSize}
          height={svgSize}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 4 3 19h5a8 8 0 0 1 8 0h5L12 4Z" />
          <path d="M12 11a4 4 0 0 1 4 4" />
        </svg>
      );
    case 'datadog':
      return wrap(
        'bg-[#632CA6] text-white',
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24" fill="currentColor">
          <path d="M6 5c-1.5 1.5-2 4-1 6.5L7 17c1 2 3 3 5 3s4-1 5-3l2-5.5C20 9 19.5 6.5 18 5l-3 2H9L6 5Zm3.5 6.5a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Zm5 0a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Z" />
        </svg>
      );
    case 'posthog':
      return wrap(
        'bg-[#EFF6FF] text-[#1D4AFF]',
        <svg
          width={svgSize}
          height={svgSize}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        >
          <path d="M4 18V10M9 18V6M14 18V12M19 18V8" />
        </svg>
      );
    case 'linear':
      return wrap(
        'bg-[#5E6AD2] text-white',
        <svg
          width={svgSize}
          height={svgSize}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
        >
          <circle cx="12" cy="12" r="8.5" />
          <path d="M6 15.5 15.5 6M9 18.5 18.5 9" />
        </svg>
      );
    case 'atlassian':
      return wrap(
        'bg-[#0052CC] text-white',
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24" fill="currentColor">
          <path d="M8.7 11.4c-.4-.5-1.1-.4-1.4.2L3.5 19c-.2.5.1 1 .7 1h5.4c.4 0 .7-.2.8-.6.9-2.2.3-5.8-1.7-8Zm4-7.4c-1.4 2.3-1.5 5.4-.3 8.1l3.6 7.3c.2.4.5.6.9.6h3.6c.6 0 .9-.6.7-1.1L14.2 4c-.3-.6-1.1-.6-1.5 0Z" />
        </svg>
      );
    case 'notion':
      return wrap(
        'bg-white text-black border border-slate-200',
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24" fill="currentColor">
          <path d="M5 4.5 15.5 3.8l3.5 2.4v13.2l-10.5.8L5 17.8V4.5Zm3.5 3.3v8.4h1.8v-5.3l3.6 5.3h1.8V7.8h-1.8v5.1l-3.6-5.1H8.5Z" />
        </svg>
      );
    case 'clickup':
      return wrap(
        'bg-[#FDF2F8] text-[#7B68EE]',
        <svg
          width={svgSize}
          height={svgSize}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m5 11 7-6 7 6" stroke="#FF02F0" />
          <path d="M6 16.5c1.8 2 4 3 6 3s4.2-1 6-3" stroke="#49CCF9" />
        </svg>
      );
    default:
      return wrap(
        'bg-sky-600 text-white',
        <svg
          width={svgSize}
          height={svgSize}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M10 13a5 5 0 0 0 7.5.5l2.5-2.5a5 5 0 0 0-7-7L11.5 5.5" />
          <path d="M14 11a5 5 0 0 0-7.5-.5L4 13a5 5 0 0 0 7 7l1.5-1.5" />
        </svg>
      );
  }
}
