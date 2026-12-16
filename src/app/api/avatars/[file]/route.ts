import { serveImage } from "@/server/images";

export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/avatars/[file]">,
): Promise<Response> {
  return serveImage("avatars", (await params).file);
}
