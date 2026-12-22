import { serveImage } from "@/server/images";

export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/products/[file]">,
): Promise<Response> {
  return serveImage("products", (await params).file);
}
