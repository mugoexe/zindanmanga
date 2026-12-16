import { serveImage } from "@/server/images";

export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/covers/[file]">,
): Promise<Response> {
  return serveImage("covers", (await params).file);
}
