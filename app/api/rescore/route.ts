// Live re-scoring at user-corrected phase times (README: human-in-the-loop).
// Pure proxy: the basketball math stays in the Python backend.

export async function POST(request: Request) {
  const backend = process.env.BACKEND_URL;
  if (!backend) {
    return Response.json(
      { error: "live re-scoring needs the analysis backend — set BACKEND_URL" },
      { status: 501 },
    );
  }
  const body = await request.text();
  const res = await fetch(`${backend.replace(/\/$/, "")}/rescore`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  }).catch(() => null);
  if (!res) {
    return Response.json({ error: "analysis backend unreachable" }, { status: 502 });
  }
  return Response.json(await res.json(), { status: res.status });
}
