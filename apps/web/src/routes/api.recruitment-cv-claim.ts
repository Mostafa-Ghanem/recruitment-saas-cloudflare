import { createFileRoute } from '@tanstack/react-router'

/** Where the local Defender agent takes its next quarantined file. */
export const Route = createFileRoute('/api/recruitment-cv-claim')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { claimCv } = await import('@/lib/server/recruitment-cv.effects')
        return claimCv(request)
      }
    }
  }
})
