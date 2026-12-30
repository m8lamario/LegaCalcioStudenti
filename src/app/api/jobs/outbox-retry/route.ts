import { authorizeCronRequest, runOutboxRetryJob } from "@/lib/jobs/outbox-retry";

export async function GET(request: Request) {
  if (!authorizeCronRequest(request)) {
    return new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED" } }), {
      status: 401,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
  const result = await runOutboxRetryJob();
  if (result.disabled) {
    return new Response(JSON.stringify({ error: { code: "INTEGRATION_DISABLED" } }), {
      status: 503,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
  return new Response(JSON.stringify(result), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
