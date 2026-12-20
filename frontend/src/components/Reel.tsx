type Props = { size?: number }

// Катушка магнитофона: обод, втулка и три прорези.
export default function Reel({ size = 22 }: Props) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="16" cy="16" r="13" />
      <circle cx="16" cy="16" r="3.2" fill="currentColor" stroke="none" />
      <path d="M16 6.5v5M7.8 21l4.3-2.5M24.2 21l-4.3-2.5" strokeLinecap="round" />
    </svg>
  )
}
