import { createFileRoute } from '@tanstack/react-router'

/** Where an approved malware scanner reports a verdict it did not give at once. */
export const Route = createFileRoute('/api/recruitment-cv-verdict')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { receiveVerdict } = await import('@/lib/server/recruitment-cv.effects')
        return receiveVerdict(request)
      }
    }
  }
})
