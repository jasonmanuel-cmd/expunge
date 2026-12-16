/**
 * The admin's site announcement (Admin > Site settings), shown at the top of
 * signed-in pages. Pages read it with getSiteSettings() and pass it in, so
 * this stays a plain component. Renders nothing when empty.
 */
export default function AnnouncementBar({ text }: { text: string | null | undefined }) {
  if (!text) return null
  return (
    <div role="status" className="bg-[#0D1B2E] text-white text-sm text-center px-4 py-2.5">
      {text}
    </div>
  )
}
