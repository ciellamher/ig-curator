// Server-only helpers shared by the planner's server actions.
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"

export type Result<T> = { success: true; data: T } | { success: false; error: string }

export async function requireUserId(): Promise<string> {
  const session = await getServerSession(authOptions)
  // @ts-ignore - id is added in the session callback
  const userId: string | undefined = session?.user?.id
  if (!userId) throw new Error("Unauthorized")
  return userId
}

/** The database dropped or couldn't open the connection (it happens now and then): worth trying again */
export function isConnectionError(e: any): boolean {
  const text = `${e?.code ?? ""} ${e?.message ?? e}`
  return /P1001|P1002|P1008|P1017|closed the connection|Can't reach database|Connection terminated|ECONNRESET|connection pool|Timed out fetching/i.test(text)
}

export async function run<T>(fn: () => Promise<T>): Promise<Result<T>> {
  for (let attempt = 0; ; attempt++) {
    try {
      return { success: true, data: await fn() }
    } catch (e: any) {
      if (isConnectionError(e) && attempt < 2) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)))
        continue
      }
      console.error("Planner action failed:", e)
      if (isConnectionError(e)) return { success: false, error: "Couldn't reach the database just now. Your content is safe: try again in a moment." }
      return { success: false, error: String(e?.message || e) }
    }
  }
}
