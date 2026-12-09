// Proxy to the FastAPI backend (README: POST /analyze — multipart video → analysis JSON)

export async function POST(request: Request) {
  // TODO: read multipart form data (the video file)
  // TODO: forward to FastAPI POST /analyze
  // TODO: return the analysis JSON to the client
  void request;
  return Response.json({ error: "not implemented" }, { status: 501 });
}
